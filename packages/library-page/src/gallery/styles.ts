/**
 * The gallery's CSS (Gallery.tsx, GalleryDetail.tsx, the Browse templates… tile, an update's changes in a card's details and in
 * Settings → Types' confirmation): part of `PAGE_CSS`, on the same neutral tokens (`--oa-page-*`).
 */
export const GALLERY_CSS = `
.oa-tile[data-browse=true] .oa-tile-art{background:none;box-shadow:inset 0 0 0 1px var(--oa-page-border-strong,var(--oa-page-border));color:var(--oa-page-text-tertiary)}
.oa-tile[data-browse=true]:hover .oa-tile-art{color:var(--oa-page-text-primary);background:var(--oa-page-hover-bg)}
.oa-tile[data-browse=true] .oa-tile-label{color:var(--oa-page-text-secondary)}
.oa-gallery{display:flex;flex-direction:column;gap:14px;min-width:0;padding-bottom:32px}
.oa-gallery-top{display:flex;align-items:center;gap:12px}
.oa-gallery-search{width:min(420px,100%)}
.oa-gallery-sources{display:flex;flex-wrap:wrap;gap:6px}
.oa-gsrc{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:0;border-radius:15px;background:var(--oa-page-hover-bg);color:var(--oa-page-text-secondary);font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}
.oa-gsrc:hover{color:var(--oa-page-text-primary)}
.oa-gsrc[aria-current=page]{background:var(--oa-page-text-primary);color:var(--oa-page-bg)}
.oa-gsrc:focus-visible,.oa-gcat:focus-visible,.oa-gcard:focus-visible,.oa-gshow-step:focus-visible,.oa-gshow-dot:focus-visible{outline:var(--oa-page-focus-ring-width,2px) solid var(--oa-page-focus-ring-color,var(--oa-page-accent));outline-offset:2px}
.oa-gsrc .oa-spinner{width:10px;height:10px;border-width:1.2px}
.oa-gsrc-mark{font-size:11px;opacity:.75}
.oa-gsrc-problem{width:7px;height:7px;border-radius:50%;background:var(--oa-page-danger)}
.oa-gallery-cats{display:flex;flex-wrap:wrap;gap:4px 14px}
.oa-gcat{padding:2px 0;border:0;background:none;color:var(--oa-page-text-tertiary);font:inherit;font-size:13px;cursor:pointer}
.oa-gcat:hover,.oa-gcat[aria-pressed=true]{color:var(--oa-page-text-primary)}
.oa-gcat[aria-pressed=true]{text-decoration:underline;text-underline-offset:4px}
.oa-gsource{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;background:var(--oa-page-hover-bg);font-size:13px;line-height:20px}
.oa-gsource h3{margin:0;font-size:14px;font-weight:600;overflow-wrap:anywhere}
.oa-gsource-line,.oa-gsource-about{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:0;color:var(--oa-page-text-secondary);overflow-wrap:anywhere}
.oa-gsource-about{display:block;white-space:pre-wrap}
.oa-gsource-from{color:var(--oa-page-text-tertiary);overflow-wrap:anywhere}
.oa-gsource-problem{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.oa-gsource-problem .oa-set-note{flex:1 1 240px;margin:0}
.oa-gsource-notes summary{color:var(--oa-page-text-tertiary);font-size:12px;cursor:pointer}
.oa-gsource-notes ul,.oa-gnotes{margin:4px 0 0;padding-left:18px;color:var(--oa-page-text-secondary);font-size:12px;line-height:18px}
.oa-gsource-notes li,.oa-gnotes li{overflow-wrap:anywhere}
.oa-gallery-status{margin:0;color:var(--oa-page-text-tertiary);font-size:13px}
.oa-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;margin:0;padding:0;list-style:none}
.oa-gcard{display:flex;flex-direction:column;width:100%;height:100%;padding:0;border:0;border-radius:14px;overflow:hidden;background:var(--oa-page-bg);box-shadow:inset 0 0 0 .5px var(--oa-page-border);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:box-shadow .15s}
.oa-gcard:hover{box-shadow:inset 0 0 0 .5px var(--oa-page-border),0 6px 18px -10px rgba(0,0,0,.35)}
.oa-gcard-pic{display:flex;align-items:center;justify-content:center;aspect-ratio:16/10;overflow:hidden;background:var(--oa-page-hover-bg)}
.oa-gcard-img{width:100%;height:100%;object-fit:cover}
.oa-gcard-art{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:var(--oa-wash,var(--oa-page-hover-bg));color:var(--oa-ink,var(--oa-page-text-tertiary))}
.oa-gcard-body{display:flex;flex-direction:column;gap:5px;min-width:0;padding:10px 12px 12px}
.oa-gcard-name{font-size:14px;font-weight:600;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oa-gcard-from{display:flex;align-items:center;gap:6px;min-width:0}
.oa-gcard-key{min-width:0;overflow:hidden;color:var(--oa-page-text-tertiary);font-size:12px;line-height:18px;text-overflow:ellipsis;white-space:nowrap}
.oa-gcard-line{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:var(--oa-page-text-secondary);font-size:13px;line-height:19px;overflow-wrap:anywhere}
.oa-gcard-by{overflow:hidden;color:var(--oa-page-text-tertiary);font-size:12px;line-height:18px;text-overflow:ellipsis;white-space:nowrap}
.oa-gallery-empty{margin:8px 0;color:var(--oa-page-text-tertiary);font-size:13px}
.oa-gallery-foot{display:flex;flex-direction:column;gap:8px;margin-top:20px;padding-top:16px;border-top:.5px solid var(--oa-page-border)}
.oa-gallery-foot-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.oa-gallery-foot-head .oa-section-title{margin:0}
.oa-gallery-foot-actions{display:flex;flex-wrap:wrap;gap:8px}
.oa-gmarkets{display:flex;flex-direction:column;margin:0;padding:0;list-style:none}
.oa-gmarket{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:.5px solid var(--oa-page-border)}
.oa-gmarket:first-child{border-top:0}
.oa-gmarket-text{display:flex;flex:1 1 240px;flex-direction:column;min-width:0}
.oa-gmarket-name{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:500}
.oa-dialog[data-wide=true]>.oa-gdetail{flex:1 1 auto;min-height:0;overflow-y:auto;margin:0 -20px;padding:2px 20px}
.oa-gdetail{display:flex;flex-direction:column;gap:12px;min-width:0}
.oa-gdetail h2{margin:0}
.oa-gdetail-top{display:flex;flex-direction:column;gap:8px}
.oa-dialog[data-wide=true]>.oa-gdetail>.oa-gdetail-top{position:sticky;top:-2px;z-index:1;margin:-2px -20px -10px;padding:2px 20px 10px;background:var(--oa-page-bg)}
.oa-gdetail-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px 12px}
.oa-gdetail-title{display:flex;flex-direction:column;gap:6px;flex:1 1 200px;min-width:0}
.oa-gdetail-do{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;flex:none;max-width:100%}
.oa-gdetail-do .oa-btn{height:32px;white-space:nowrap}
.oa-gdetail-do .oa-btn[data-state=working]{cursor:progress}
.oa-dialog .oa-gdetail-line{color:var(--oa-page-text-primary)}
.oa-dialog .oa-gdetail-text{white-space:pre-wrap}
.oa-gdetail-facts{display:flex;flex-direction:column;gap:6px}
.oa-gdetail-as{display:flex;flex-direction:column;gap:8px}
.oa-gdetail-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.oa-gdetail-skill{display:flex;flex-direction:column;gap:6px}
.oa-gdetail-pre{max-height:320px}
.oa-gdetail .oa-dialog-actions{margin-top:4px}
.oa-gshow{display:flex;flex-direction:column;gap:8px}
.oa-gshow-frame{display:flex;align-items:center;justify-content:center;aspect-ratio:16/10;border-radius:12px;overflow:hidden;background:var(--oa-page-hover-bg)}
.oa-gshow-img{width:100%;height:100%;object-fit:contain}
.oa-gshow-empty{width:100%;height:100%}
.oa-gshow-nav{display:flex;align-items:center;justify-content:center;gap:10px}
.oa-gshow-step{width:28px;height:28px;padding:0;border:0;border-radius:14px;background:var(--oa-page-hover-bg);color:var(--oa-page-text-secondary);font:inherit;font-size:16px;line-height:28px;cursor:pointer}
.oa-gshow-step:hover{color:var(--oa-page-text-primary)}
.oa-gshow-dots{display:flex;gap:6px}
.oa-gshow-dot{width:8px;height:8px;padding:0;border:0;border-radius:50%;background:var(--oa-page-border-strong,var(--oa-page-border));cursor:pointer}
.oa-gshow-dot[aria-current=true]{background:var(--oa-page-text-primary)}
.oa-set-changes{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:10px;box-shadow:inset 0 0 0 .5px var(--oa-page-border)}
.oa-set-diff>span{display:block}
.oa-set-diff>span[data-line=added]{color:var(--oa-set-success)}
.oa-set-diff>span[data-line=removed]{color:var(--oa-page-danger)}
@media (prefers-reduced-motion:reduce){.oa-gcard{transition:none}}
`;
