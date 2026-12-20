/**
 * The gallery's CSS (Gallery.tsx, GalleryDetail.tsx, TemplateCard.tsx, TemplateUse.tsx, the home page's official
 * templates and the Browse templates… tile, an update's changes in the install confirmation): part of `PAGE_CSS`, on
 * the same neutral tokens (`--oa-page-*`).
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
.oa-gsrc:focus-visible,.oa-gcat:focus-visible,.oa-gcard-open:focus-visible,.oa-gcard-use:focus-visible,.oa-gshow-step:focus-visible,.oa-gshow-thumb:focus-visible,.oa-gdetail-close:focus-visible,.oa-glink:focus-visible{outline:var(--oa-page-focus-ring-width,2px) solid var(--oa-page-focus-ring-color,var(--oa-page-accent));outline-offset:2px}
.oa-gcard-open:focus-visible{outline-offset:-2px}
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
.oa-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:20px;margin:0;padding:0;list-style:none}
.oa-gcard{position:relative;display:flex;flex-direction:column;min-width:0;border-radius:12px;overflow:hidden;background:var(--oa-page-bg);box-shadow:inset 0 0 0 .5px var(--oa-page-border);transition:box-shadow .15s}
.oa-gcard:hover{box-shadow:inset 0 0 0 .5px var(--oa-page-border-strong,var(--oa-page-border)),0 6px 20px rgba(0,0,0,.06)}
.oa-gcard-open{display:flex;flex:1 1 auto;flex-direction:column;width:100%;min-width:0;padding:0;border:0;border-radius:12px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.oa-gcard-pic{display:flex;align-items:center;justify-content:center;aspect-ratio:16/10;overflow:hidden;background:var(--oa-page-hover-bg);box-shadow:inset 0 -.5px 0 var(--oa-page-border)}
.oa-gcard-img{width:100%;height:100%;object-fit:cover;object-position:top center}
.oa-gcard-art{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:var(--oa-wash,var(--oa-page-hover-bg));color:var(--oa-ink,var(--oa-page-text-tertiary))}
.oa-gcard-body{display:flex;flex:1 1 auto;flex-direction:column;gap:6px;min-width:0;padding:12px 14px 14px}
.oa-gcard-title{display:flex;align-items:center;gap:6px;min-width:0}
.oa-gcard-name{min-width:0;font-size:15px;font-weight:600;line-height:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oa-gcard-about{display:flex;flex:1 1 auto;flex-direction:column;gap:6px;min-width:0}
.oa-gcard-line{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;min-height:38px;overflow:hidden;color:var(--oa-page-text-secondary);font-size:13px;line-height:19px;overflow-wrap:anywhere}
.oa-gcard-foot{display:flex;align-items:center;gap:6px;min-width:0;min-height:30px;margin-top:auto;padding-top:6px;overflow:hidden;color:var(--oa-page-text-secondary);font-size:12px;line-height:16px}
.oa-gcard[data-use=true] .oa-gcard-foot{padding-right:72px}
.oa-gcard-base{flex:none;max-width:60%;padding:2px 7px;border-radius:5px;background:var(--oa-page-hover-bg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oa-gcard-from{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oa-gcard-state{flex:none;color:var(--oa-set-success)}
.oa-gcard-state[data-state=update]{color:var(--oa-page-accent)}
.oa-gcard-state[data-state=clash]{color:var(--oa-set-warning)}
.oa-gcard-use{position:absolute;right:14px;bottom:14px;height:30px;padding:0 14px;border:0;border-radius:8px;background:var(--oa-page-bg);box-shadow:inset 0 0 0 .5px var(--oa-page-border-strong,var(--oa-page-border));color:var(--oa-page-text-primary);font:inherit;font-size:13px;cursor:pointer}
.oa-gcard:hover .oa-gcard-use,.oa-gcard:focus-within .oa-gcard-use{background:var(--oa-page-accent);box-shadow:none;color:#fff}
.oa-gofficial{display:inline-flex;flex:none;align-items:center;gap:3px;padding:1px 7px 1px 5px;border-radius:999px;background:color-mix(in srgb,var(--oa-page-accent) 10%,transparent);color:var(--oa-page-accent);font-size:11px;font-weight:600;line-height:16px;white-space:nowrap}
.oa-glink{display:inline;padding:0;border:0;background:none;color:var(--oa-page-accent);font:inherit;cursor:pointer}
.oa-glink:hover{text-decoration:underline;text-underline-offset:3px}
.oa-home-templates{display:flex;flex-direction:column;gap:14px;margin:4px 0 28px}
.oa-home-templates-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 16px}
.oa-home-templates-words{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;min-width:0}
.oa-home-templates-words h2{margin:0;font-size:17px;font-weight:600;line-height:24px}
.oa-home-templates-words p{margin:0;color:var(--oa-page-text-secondary);font-size:13px}
.oa-home-templates-head .oa-glink{font-size:13px}
.oa-home-templates-row{display:grid;gap:20px;margin:0;padding:0;list-style:none}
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
.oa-gdetail .oa-set-preview{flex:none;margin:0;padding:0;overflow:visible}
.oa-gdetail .oa-dialog-actions{margin-top:4px}
.oa-dialog[data-wide=true].oa-gdetail-dialog{position:relative;width:min(1000px,100%);max-height:min(780px,calc(100vh - 48px));padding:0;overflow:hidden}
.oa-dialog[data-wide=true].oa-gdetail-dialog>.oa-gdetail{flex-direction:row;flex-wrap:wrap;gap:0;margin:0;padding:0}
.oa-gdetail-close{position:absolute;top:14px;right:14px;z-index:1;display:flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:none;color:var(--oa-page-text-secondary);cursor:pointer}
.oa-gdetail-close:hover{background:var(--oa-page-hover-bg);color:var(--oa-page-text-primary)}
.oa-gdetail-media{display:flex;flex:1 1 460px;flex-direction:column;justify-content:center;min-width:0;padding:28px;background:var(--oa-page-hover-bg)}
.oa-gdetail-art{min-height:240px}
.oa-gdetail-info{display:flex;flex:1 1 340px;flex-direction:column;gap:18px;min-width:0;padding:32px 32px 28px}
.oa-gdetail-head{display:flex;flex-direction:column;gap:6px;padding-right:32px}
.oa-gdetail-title{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.oa-dialog .oa-gdetail-title h2{margin:0;font-size:24px;font-weight:700;line-height:32px}
.oa-gdetail-title .oa-gofficial{padding:2px 8px 2px 6px;font-size:12px}
.oa-gdetail .oa-set-tag[data-tone=success]{background:color-mix(in srgb,var(--oa-set-success) 12%,transparent);color:var(--oa-set-success)}
.oa-dialog .oa-gdetail-meta{display:flex;flex-wrap:wrap;gap:0 6px;color:var(--oa-page-text-secondary);font-size:13px;line-height:18px}
.oa-gdetail-meta>span+span::before{content:'·';margin-right:6px}
.oa-dialog .oa-gdetail-text{color:var(--oa-page-text-primary);font-size:14px;line-height:22px;white-space:pre-wrap}
.oa-gdetail-asks{display:flex;flex-direction:column;gap:8px}
.oa-gdetail-asks h3{margin:0;color:var(--oa-page-text-secondary);font-size:12px;font-weight:600;line-height:16px}
.oa-gdetail-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.oa-gdetail-chips li{padding:4px 10px;border-radius:999px;box-shadow:inset 0 0 0 .5px var(--oa-page-border-strong,var(--oa-page-border));font-size:13px;line-height:18px;overflow-wrap:anywhere}
.oa-gdetail-box{display:flex;flex-direction:column;gap:10px;margin:0;padding:14px 16px;border-radius:10px;background:var(--oa-page-hover-bg);list-style:none}
.oa-gdetail-box li{display:flex;align-items:flex-start;gap:10px;font-size:13px;line-height:18px;overflow-wrap:anywhere}
.oa-gdetail-box li>svg{flex:none;margin-top:1px;color:var(--oa-page-text-secondary)}
.oa-gdetail-box li[data-tone=safe]>svg{color:var(--oa-set-success)}
.oa-gdetail-skill-row{display:flex;flex-wrap:wrap;align-items:center;gap:0 4px}
.oa-gdetail-skill-row .oa-set-loading{margin:0 0 0 6px;font-size:12px}
.oa-gdetail-pre{max-height:320px;margin:0}
.oa-gdetail-as{display:flex;flex-direction:column;gap:8px}
.oa-gdetail-foot{display:flex;flex-direction:column;gap:10px;margin-top:auto}
.oa-gdetail-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.oa-gdetail-actions .oa-btn{height:40px;padding:0 18px;font-size:14px}
.oa-gdetail-actions .oa-btn[data-primary=true]{flex:1 1 180px;font-weight:600}
.oa-dialog .oa-gdetail-note{color:var(--oa-page-text-secondary);font-size:12px;line-height:17px}
.oa-gshow{display:flex;flex-direction:column;gap:14px}
.oa-gshow-frame{position:relative;display:flex;align-items:center;justify-content:center;height:min(520px,56vh);overflow:hidden}
.oa-gshow-img{width:100%;height:100%;object-fit:contain}
.oa-gshow-empty{width:100%;height:100%}
.oa-gshow-step{position:absolute;top:50%;display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:50%;background:var(--oa-page-bg);box-shadow:inset 0 0 0 .5px var(--oa-page-border-strong,var(--oa-page-border));color:var(--oa-page-text-primary);cursor:pointer;transform:translateY(-50%)}
.oa-gshow-step[data-side=prev]{left:0}
.oa-gshow-step[data-side=next]{right:0}
.oa-gshow-step:hover{background:var(--oa-page-hover-bg)}
.oa-gshow-strip{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.oa-gshow-thumb{width:64px;height:48px;padding:0;border:1px solid var(--oa-page-border);border-radius:5px;overflow:hidden;background:none;cursor:pointer}
.oa-gshow-thumb[aria-current=true]{border:2px solid var(--oa-page-accent)}
.oa-gshow-thumb-img{display:block;width:100%;height:100%;object-fit:cover}
.oa-gstart .oa-start-body{padding-top:0}
.oa-gstart-head{display:flex;align-items:center;gap:12px;margin-bottom:14px}
.oa-gstart-pic{display:flex;flex:none;width:72px;height:45px;border-radius:8px;overflow:hidden;background:var(--oa-page-hover-bg)}
.oa-gstart-pic .oa-gcard-img{object-position:top center}
.oa-gstart-titles{display:flex;flex-direction:column;gap:2px;min-width:0}
.oa-dialog .oa-gstart-titles h2{margin:0}
.oa-gstart-line{color:var(--oa-page-text-secondary);font-size:13px;line-height:18px}
.oa-gstart-banner{display:flex;align-items:flex-start;gap:10px;margin-bottom:14px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--oa-page-accent) 8%,transparent);color:var(--oa-page-text-primary);font-size:13px;line-height:19px;overflow-wrap:anywhere}
.oa-gstart-banner>svg{flex:none;margin-top:2px;color:var(--oa-page-accent)}
.oa-gconfirm{display:flex;flex-direction:column;gap:12px;min-width:0}
.oa-dialog .oa-gconfirm h2{margin:0}
.oa-dialog .oa-gconfirm-from{font-size:13px;line-height:19px}
.oa-gconfirm-from b{color:var(--oa-page-text-primary);font-weight:600}
.oa-gconfirm-warn{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--oa-set-warning) 12%,transparent);color:var(--oa-page-text-primary);font-size:13px;line-height:19px}
.oa-gconfirm-warn>svg{flex:none;margin-top:2px;color:var(--oa-set-warning)}
.oa-gconfirm-facts{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px 12px;margin:0;font-size:13px;line-height:19px}
.oa-gconfirm-facts dt{color:var(--oa-page-text-secondary)}
.oa-gconfirm-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
.oa-gconfirm-list{display:flex;flex-direction:column}
.oa-gconfirm-list b{font-weight:600}
.oa-gconfirm-files{display:flex;flex-direction:column;gap:2px}
.oa-gconfirm-verified{display:inline-flex;align-items:center;gap:4px;color:var(--oa-set-success)}
.oa-gconfirm-unverified{color:var(--oa-page-text-tertiary)}
.oa-gconfirm-skill summary{color:var(--oa-page-text-secondary);font-size:13px;cursor:pointer}
.oa-gconfirm-skill pre{max-height:240px;margin-top:8px}
.oa-dialog[data-wide=true]>.oa-gconfirm{flex:1 1 auto;min-height:0;overflow-y:auto;margin:0 -20px;padding:2px 20px}
.oa-set-changes{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:10px;box-shadow:inset 0 0 0 .5px var(--oa-page-border)}
.oa-set-diff>span{display:block}
.oa-set-diff>span[data-line=added]{color:var(--oa-set-success)}
.oa-set-diff>span[data-line=removed]{color:var(--oa-page-danger)}
@media (prefers-reduced-motion:reduce){.oa-gcard{transition:none}}
@media (max-width:720px){.oa-gdetail-media{padding:16px}.oa-gdetail-info{padding:20px}.oa-gshow-frame{height:min(320px,44vh)}}
`;
