/** Draaiend 3D-huis in goudlicht (pure CSS 3D, geen WebGL nodig). */
export function House3D() {
  return (
    <>
      <div className="house3d">
        <i className="hw front" /><i className="hw back" /><i className="hw left" /><i className="hw right" />
        <i className="hr r1" /><i className="hr r2" /><i className="hg g1" /><i className="hg g2" />
        <i className="hdoor" /><i className="hwin w1" /><i className="hwin w2" />
      </div>
      <div className="house-shadow" />
    </>
  );
}

/** Kop van het dashboard zoals in een filmische productsite: groot woord schuift achter het draaiende huis door. */
export function HouseHero({ words }: { words: string[] }) {
  return (
    <div className="house-hero" aria-hidden="true">
      <div className="hh-marquee"><div>{[...words, ...words].map((w, i) => <span key={i}>{w}</span>)}</div></div>
      <div className="hh-stage"><House3D /></div>
    </div>
  );
}
