// akimbo 1.0.0(Jamie Whiting, MIT)을 웹 워커에서 쓰기 위한 진입부. 체스티처에서 추가한 파일이다.
// 자바스크립트가 한 깊이씩 iterate를 부르므로, 그 사이에 멈추라는 요청을 받을 수 있다.
mod attacks;
mod clock;
mod consts;
mod frc;
mod moves;
mod network;
mod position;
mod search;
mod tables;
mod thread;
mod util;

use std::sync::atomic::AtomicBool;

use consts::Score;
use frc::Castling;
use moves::Move;
use position::Position;
use tables::HashTable;
use thread::ThreadData;

const BUF: usize = 32768;
static mut INPUT: [u8; BUF] = [0; BUF];

struct Engine {
    td: ThreadData<'static>,
    tt: &'static HashTable,
    pos: Position,
    past: Vec<u64>,
    roots: Vec<Move>,
    scores: Vec<i32>,
    out: String,
}
static mut ENGINE: Option<Engine> = None;

#[allow(static_mut_refs)]
fn engine() -> &'static mut Engine { unsafe { ENGINE.as_mut().unwrap() } }
#[allow(static_mut_refs)]
fn input(len: usize) -> &'static str { unsafe { std::str::from_utf8(&INPUT[..len]).unwrap_or("") } }

fn legal(pos: &Position, castling: &Castling) -> Vec<Move> {
    pos.movegen::<true>(castling).iter().copied().filter(|&m| { let mut n = *pos; !n.make(m, castling) }).collect()
}

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn input_ptr() -> *const u8 { unsafe { INPUT.as_ptr() } }
#[no_mangle]
pub extern "C" fn output_ptr() -> *const u8 { engine().out.as_ptr() }

#[no_mangle]
pub extern "C" fn init(hash_mb: usize) {
    let mut table = HashTable::default();
    table.resize(hash_mb);
    let tt: &'static HashTable = Box::leak(Box::new(table));
    let abort: &'static AtomicBool = Box::leak(Box::new(AtomicBool::new(false)));
    let mut castling = Castling::default();
    let pos = Position::from_fen(util::STARTPOS, &mut castling);
    let td = ThreadData::new(abort, tt, Vec::new(), Default::default(), castling);
    unsafe { ENGINE = Some(Engine { td, tt, pos, past: Vec::new(), roots: Vec::new(), scores: Vec::new(), out: String::new() }) };
}

#[no_mangle]
pub extern "C" fn new_game() {
    let e = engine();
    e.tt.clear();
    e.td.htable.clear();
}

/// "<fen 여섯 칸> [moves 수순]"
#[no_mangle]
pub extern "C" fn position(len: usize) {
    let e = engine();
    let (fen, moves) = input(len).split_once("moves").unwrap_or((input(len), ""));
    e.pos = Position::from_fen(fen, &mut e.td.castling);
    e.past.clear();
    for m in moves.split_whitespace() {
        e.past.push(e.pos.hash());
        if let Some(&mov) = legal(&e.pos, &e.td.castling).iter().find(|x| x.to_uci(&e.td.castling) == m) {
            e.pos.make(mov, &e.td.castling);
        }
    }
}

/// 탐색 준비. 입력 글: 이 수들 중에서만 고른다 (비었으면 모두). 살펴볼 수의 개수를 돌려준다
#[no_mangle]
pub extern "C" fn start(len: usize) -> usize {
    let e = engine();
    let only: Vec<&str> = input(len).split_whitespace().collect();
    let c = e.td.castling;
    e.roots = legal(&e.pos, &c).into_iter().filter(|m| only.is_empty() || only.contains(&m.to_uci(&c).as_str())).collect();
    e.scores = vec![0; e.roots.len()];
    e.pos.check = e.pos.in_check();
    search::reset(&mut e.td, e.past.clone());
    e.tt.age_up();
    e.roots.len()
}

/// 한 깊이를 본다. 결과 글(UCI info 줄들)의 길이, max_ms 안에 끝내지 못했으면 0 (다시 부르면 기억해 둔 판 덕에 이어서 본다)
#[no_mangle]
pub extern "C" fn iterate(depth: i32, multipv: usize, max_ms: f64) -> usize {
    let e = engine();
    e.td.store_stop(false);
    e.td.timing = clock::Instant::now();
    e.td.max_time = max_ms as u128;
    let mut found: Vec<(i32, Vec<Move>)> = Vec::new();
    for k in 0..multipv.min(e.roots.len()) {
        e.td.root_moves.clear();
        for &m in &e.roots {
            if !found.iter().any(|(_, pv)| pv[0] == m) { e.td.root_moves.push(m); }
        }
        e.td.all_roots = k == 0 && e.td.root_moves.len() == legal(&e.pos, &e.td.castling).len();
        let score = search::at_depth(&e.pos, &mut e.td, e.scores[k], depth);
        if e.td.stop_is_set() {
            e.td.stack.truncate(e.past.len());
            e.td.ply = 0;
            e.td.min_nmp_ply = 0;
            return 0;
        }
        let mut pv: Vec<Move> = e.td.plied[0].pv_line.to_vec();
        if pv.is_empty() { pv.push(e.td.root_moves[0]); }
        found.push((score, pv));
    }
    found.sort_by_key(|(s, _)| -s);
    e.out.clear();
    for (k, (score, pv)) in found.iter().enumerate() {
        e.scores[k] = *score;
        let s = if score.abs() >= Score::MATE {
            let n = if *score < 0 { score.abs() - Score::MAX } else { Score::MAX - score + 1 };
            format!("mate {}", n / 2)
        } else {
            format!("cp {score}")
        };
        let line: Vec<String> = pv.iter().map(|m| m.to_uci(&e.td.castling)).collect();
        e.out += &format!("info depth {depth} seldepth {} multipv {} score {s} nodes {} pv {}\n", e.td.seldepth, k + 1, e.td.nodes(), line.join(" "));
    }
    e.out.len()
}
