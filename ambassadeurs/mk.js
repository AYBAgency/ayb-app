const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://'+process.argv[2],{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(800);
const ft=`<div style="width:100%;font:7.5pt Manrope,Arial,sans-serif;color:#5d6573;padding:0 20mm;display:flex;justify-content:space-between;align-items:center"><span style="color:#9a7a3f;font-weight:700">AYB</span><span>Ambassadeursovereenkomst</span><span>Paraaf AYB ______ &nbsp; Paraaf Ambassadeur ______</span><span>Pagina <span class="pageNumber"></span> van <span class="totalPages"></span></span></div>`;
await p.pdf({path:process.argv[3],format:'A4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:true,headerTemplate:'<span></span>',footerTemplate:ft});await b.close()})();
