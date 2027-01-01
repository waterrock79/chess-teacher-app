// 웹에는 std::time이 없어 자바스크립트 시계를 쓴다
#[link(wasm_import_module = "env")]
extern "C" { fn now() -> f64; }
#[derive(Clone, Copy)]
pub struct Instant(f64);
pub struct Elapsed(f64);
impl Instant {
    pub fn now() -> Self { Self(unsafe { now() }) }
    pub fn elapsed(&self) -> Elapsed { Elapsed(unsafe { now() } - self.0) }
}
impl Elapsed { pub fn as_millis(&self) -> u128 { self.0.max(0.0) as u128 } }
