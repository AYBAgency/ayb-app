export function Placeholder({ group, title, text }: { group: string; title: string; text: string }) {
  return (
    <>
      <div><div className="eyebrow">{group}</div><h1>{title}</h1></div>
      <div className="empty" style={{ textAlign: 'left', display: 'grid', gap: 6 }}>
        <span className="tag gold" style={{ justifySelf: 'start' }}>Volgende bouwstap</span>
        <span>{text}</span>
      </div>
    </>
  );
}
