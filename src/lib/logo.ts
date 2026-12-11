/** Logo verkleinen tot max. 360 px en als PNG-data-URL bewaren (blijft klein in de opslag). */
export function shrinkLogo(f: File): Promise<string> {
  return new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      const k = Math.min(1, 360 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('geen beeld')); };
    img.src = url;
  });
}
