// Riffet injects palette, font scale and corner tokens in the isolated document.
export const styles = `
#root{max-width:1200px;margin:auto;padding:0 var(--riffet-space-5) var(--riffet-space-5);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;container:bench / inline-size}
#root *{box-sizing:border-box}
.rb-top{display:flex;align-items:center;justify-content:space-between;gap:var(--riffet-space-2);border-bottom:var(--riffet-border-width) solid var(--line);margin-bottom:var(--riffet-space-5);flex-wrap:nowrap}
.rb-tabs{height:calc(var(--riffet-control-height) + var(--riffet-space-3));min-width:0;max-width:100%}
.rb-document{display:flex;flex-direction:column;gap:var(--riffet-space-5);font-size:var(--riffet-text-ui);line-height:var(--riffet-leading-ui)}
.rb-document h2{font-size:var(--text-lg);line-height:var(--text-lg--line-height);font-weight:600}
.rb-block{padding-block:var(--riffet-space-3)}
.rb-end{display:flex;justify-content:flex-end}
.rb-config,.rb-rates{display:grid;gap:var(--riffet-space-3);align-items:center;grid-template-columns:minmax(0,1fr) auto}
.rb-agent-config{grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto}
.rb-rates{grid-template-columns:repeat(4,minmax(0,1fr))}
.rb-check{display:flex;align-items:center;gap:var(--riffet-space-2);cursor:pointer;min-height:var(--riffet-control-height);width:fit-content;max-width:100%}
.rb-group-label{font-weight:500;color:var(--fg-2);margin-bottom:var(--riffet-space-1)}
.rb-check:has(:disabled){cursor:default;color:var(--fg-3)}
.rb-box{display:inline-flex;flex:none}
.rb-select{display:block;min-width:0;max-width:min(100%,28em)}
.rb-field .rb-select{max-width:100%}
.rb-stack, .rb-page,.rb-field{display:flex;flex-direction:column;min-width:0;gap:var(--riffet-space-3)}
.rb-field{gap:var(--riffet-space-1);flex:1;min-width:min(10em,100%)}
.rb-page{gap:var(--riffet-space-5)}
.rb-page:focus{outline:none}
.rb-narrow{max-width:768px;margin-inline:auto;width:100%}
.rb-row{display:flex;align-items:center;gap:var(--riffet-space-2);flex-wrap:wrap;min-width:0}
.rb-between{justify-content:space-between}
.rb-title{font-size:var(--riffet-text-reading);font-weight:600;line-height:var(--riffet-leading-reading);margin:0}
.rb-note{font-size:var(--riffet-text-small);line-height:var(--riffet-leading-small);color:var(--fg-3)}
.rb-surface{border-radius:var(--riffet-radius-card);background:var(--bg-subtle);padding:var(--riffet-space-4);min-width:0}
.rb-empty{padding:calc(var(--riffet-space-5) * 3) var(--riffet-space-3);align-items:center;text-align:center}
.rb-twin{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--riffet-space-4)}
.rb-table{overflow:auto;max-width:100%;min-width:0}
.rb-table table{width:100%;text-align:left;font-size:inherit}
.rb-table td,.rb-table th{padding:var(--riffet-space-2);border-bottom:1px solid var(--line);text-align:right;vertical-align:middle;white-space:nowrap}
.rb-table td:first-child,.rb-table th:first-child{text-align:left;white-space:normal;min-width:9em}
.rb-table th{font-size:var(--riffet-text-small);font-weight:500;color:var(--fg-3)}
.rb-table tbody tr:hover{background:var(--bg-hover)}
.rb-table button{height:auto;min-height:var(--riffet-control-height);padding:var(--riffet-space-1);white-space:normal}
.rb-heat{display:block;padding:var(--riffet-space-1) var(--riffet-space-2);border-radius:var(--riffet-radius-control)}
.rb-details{min-width:0;max-width:100%}
.rb-details>summary{
  list-style:none;display:flex;align-items:center;gap:var(--riffet-space-2);
  min-height:var(--riffet-control-height);padding-block:var(--riffet-space-1);
  border-radius:var(--riffet-radius-control);color:var(--fg-2);font-weight:500;cursor:pointer;user-select:none;
}
.rb-details>summary::-webkit-details-marker{display:none}
.rb-details>summary>svg{
  width:var(--riffet-text-reading);height:var(--riffet-text-reading);flex:none;color:var(--fg-3);
  transition:transform var(--duration-base,200ms) var(--ease-standard,cubic-bezier(.2,0,0,1)),color var(--duration-fast,150ms);
}
.rb-details[open]>summary>svg{transform:rotate(90deg)}
.rb-details[open]>summary,.rb-details>summary:is(:hover,:focus-visible),
.rb-details>summary:is(:hover,:focus-visible)>svg{color:var(--fg)}
.rb-details>summary:hover{background:var(--bg-hover)}
.rb-details>.rb-stack{padding-block:var(--riffet-space-2)}
.rb-details ul{margin:0;padding-inline-start:var(--riffet-space-5);color:var(--fg-2)}
.rb-details li+li{margin-top:var(--riffet-space-1)}
.rb-details li::marker{color:var(--fg-3)}
.rb-step ul{list-style:disc;padding-inline-start:var(--riffet-space-5);color:var(--fg-2)}
.rb-step li+li{margin-top:var(--riffet-space-1)}
.rb-material,.rb-step{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--riffet-space-2)}
.rb-step p+.rb-title{margin-top:var(--riffet-space-2);font-size:var(--riffet-text-ui)}
.rb-text{white-space:pre-wrap;overflow-wrap:anywhere;min-width:0;user-select:text;font-size:var(--riffet-text-reading);line-height:var(--riffet-leading-reading);margin:0}
pre.rb-text{background:var(--bg-subtle);border:var(--riffet-border-width) solid var(--line);border-radius:var(--riffet-radius-container);padding:var(--riffet-space-3);overflow:auto;font:var(--riffet-text-small)/var(--riffet-leading-ui) var(--riffet-font-mono)}
/* Shared column widths keep the same configuration aligned across all cases. */
.rb-results{max-width:64rem;width:100%;margin-inline:auto;gap:var(--riffet-space-3)}
.rb-run-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--riffet-space-2)}
.rb-run-pick{min-width:0;max-width:100%}
.rb-run-pick>button{font-weight:600}
.rb-run-card{min-width:0;background:var(--bg-elevated);border:var(--riffet-border-width) solid var(--line-strong);border-radius:var(--riffet-radius-card);overflow:hidden;font-size:var(--riffet-text-ui);line-height:var(--riffet-leading-ui)}
.rb-summary{display:grid;gap:var(--riffet-space-3);padding:var(--riffet-space-4);border-bottom:var(--riffet-border-width) solid var(--line)}
.rb-summary strong{font-weight:500}
.rb-grid-scroll{max-height:72dvh;overflow:auto;overscroll-behavior-inline:contain;scroll-padding-block-start:9rem}
.rb-grid-scroll:focus-visible{outline-offset:calc(-1 * var(--riffet-space-1))}
.rb-grid{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed;text-align:left}
.rb-grid th,.rb-grid td{font-weight:400;vertical-align:middle;text-align:left;min-width:0}
.rb-grid th{padding:var(--riffet-space-3) var(--riffet-space-4)}
.rb-grid thead th{position:sticky;top:0;z-index:2;background:var(--bg-subtle);vertical-align:top;padding-block:var(--riffet-space-4);border-bottom:var(--riffet-border-width) solid var(--line-strong)}
.rb-grid tr>th:first-child{position:sticky;left:0;width:var(--rb-case-width);z-index:1}
.rb-grid thead th:first-child{z-index:3;vertical-align:bottom}
.rb-grid tr>*+*{border-inline-start:var(--riffet-border-width) solid var(--line)}
.rb-grid tbody th{background:var(--bg-elevated);font-weight:500}
.rb-grid tbody th .rb-note{font-weight:400}
.rb-grid tbody+tbody tr:first-child>*{border-top:var(--riffet-border-width) solid var(--line-strong)}
.rb-grid tbody tr+tr>*{border-top:var(--riffet-border-width) solid var(--line-soft)}
.rb-grid td{padding:var(--riffet-space-1) var(--riffet-space-2)}
.rb-grid tbody tr:hover>*{background-color:var(--bg-subtle)}
.rb-model-title{font-weight:600;color:var(--fg);font-size:var(--riffet-text-reading);line-height:var(--riffet-leading-reading);margin-bottom:var(--riffet-space-1)}
.rb-track{display:flex;gap:calc(var(--riffet-space-1) / 2);margin-block:var(--riffet-space-3) var(--riffet-space-2)}
.rb-track span{height:var(--riffet-space-1);flex:1;border-radius:var(--riffet-radius-control);background:var(--line-strong)}
.rb-track [data-tone=success]{background:var(--success)}
.rb-track [data-tone=danger]{background:var(--danger)}
.rb-track [data-tone=warning]{background:var(--warning)}
.rb-track [data-tone=accent]{background:var(--accent)}
.rb-track [data-tone=idle]{background:var(--fg-4)}
.rb-grid .rb-cell,.rb-state{display:flex;align-items:center;justify-content:flex-start;width:100%;height:auto;min-height:calc(var(--riffet-control-height) + var(--riffet-space-2));gap:var(--riffet-space-2);padding:var(--riffet-space-1) var(--riffet-space-2);white-space:normal;font-weight:400;color:var(--fg-3);border-radius:var(--riffet-radius-control)}
.rb-grid .rb-cell{color:var(--fg);text-align:left;transition-property:color,background-color}
.rb-grid .rb-cell:active{scale:1}
.rb-grid .rb-cell>svg{color:var(--fg-4);width:var(--riffet-text-reading);height:var(--riffet-text-reading)}
.rb-grid .rb-cell:hover>svg{color:var(--fg-2)}
.rb-outcome{display:inline-flex;align-items:center;gap:var(--riffet-space-2);margin-inline-end:auto}
.rb-timing{color:var(--fg-2);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.rb-timing>span{display:block;color:var(--fg-3);font-size:var(--riffet-text-small)}
.rb-now{background:var(--accent-soft);color:var(--fg);font-weight:500}
.rb-cell-note{padding:0 var(--riffet-space-2) var(--riffet-space-2);font-size:var(--riffet-text-small);line-height:var(--riffet-leading-small);color:var(--fg-3)}
.rb-grid{--rb-case-width:14rem;--rb-model-width:13rem;min-width:calc(var(--rb-case-width) + var(--rb-columns) * var(--rb-model-width))}
@container bench (max-width:40rem){
 .rb-grid{--rb-case-width:clamp(7rem,34cqi,11rem);--rb-model-width:11rem}
 .rb-grid th{padding-inline:var(--riffet-space-2)}
 .rb-grid td{padding-inline:var(--riffet-space-1)}
 .rb-summary{padding:var(--riffet-space-3)}
 .rb-grid .rb-cell,.rb-state{padding-inline:var(--riffet-space-1);gap:var(--riffet-space-1)}
}
@media(hover:none){.rb-grid .rb-cell{min-height:calc(var(--riffet-control-height) + var(--riffet-space-3))}}
.rb-warn{color:var(--danger);margin-block:var(--riffet-space-3)}
.rb-choices{display:flex;justify-content:center;gap:var(--riffet-space-2);flex-wrap:wrap}
.rb-choices button[aria-pressed=true]{background:var(--primary);color:var(--primary-fg)}
@container bench (max-width:40rem){
 .rb-twin{grid-template-columns:minmax(0,1fr)}
 .rb-rates{grid-template-columns:repeat(2,minmax(0,1fr))}
 .rb-agent-config{grid-template-columns:minmax(0,1fr) auto}
 .rb-agent-config>:first-child{grid-column:1/-1}
 .rb-field{min-width:min(12em,100%)}
}
@container bench (max-width:30rem){
 .rb-document{gap:var(--riffet-space-4)}
 .rb-tabs{flex:1}
}
@media(max-width:40rem){#root{padding-inline:var(--riffet-space-3)}}
@media(hover:none){.rb-check,.rb-details>summary{min-height:calc(var(--riffet-control-height) + var(--riffet-space-3))}}
@media(prefers-reduced-motion:reduce){.rb-details>summary>svg{transition:none}}
`;
