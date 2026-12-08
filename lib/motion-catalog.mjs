// Single source of truth for model choices, renderer validation and exports.
const group=(category,entries)=>entries.map(([id,description])=>({id,category,description}));
export const MOTION_CATALOG=[
 ...group('text',[
 ['rise','Masked rise from below'],['drop','Masked drop from above'],['slide-left','Slide from the left'],['slide-right','Slide from the right'],
 ['scale-in','Scale up from a compact wordmark'],['spring-pop','Spring entrance with restrained overshoot'],['blur-reveal','Resolve from soft blur'],['typewriter','Reveal successive characters'],
 ['word-stagger','Words arrive sequentially'],['char-stagger','Characters rise with a short stagger'],['tracking-settle','Expanded tracking settles into place'],['outline-fill','Outlined letters fill with ink'],
 ['highlight-wipe','Accent band sweeps behind text'],['split-lines','Alternating lines enter from opposing sides'],['rotate-in','Small rotation settles level'],['clip-reveal','Horizontal text mask opens'],
 ]),
 ...group('composition',[
 ['photo-card','Rising photo with shadow and spring settle'],['polaroid','Rotating paper-mounted photo'],['split-panel','Two offset crops of the same source reveal together'],['filmstrip','Moving strip of three views of one source'],
 ['stacked-cards','Source photo fans out over backing cards'],['rounded-window','Rounded photo aperture expands'],['circle-window','Circular aperture grows around a photo'],['diagonal-window','Diagonal photo mask opens'],
 ['inset-detail','Inset enlarges an actual crop of the source'],['floating-tiles','Four source quadrants converge into one image'],
 ]),
 ...group('transition',[
 ['slide','Smooth lateral push'],['slide-up','Smooth upward push'],['dissolve','Short cross-dissolve'],['wipe','Left-to-right reveal'],['wipe-down','Top-to-bottom reveal'],['circle-open','Circular reveal expands'],
 ['circle-close','Circular mask contracts'],['radial','Radial sweep'],['diagonal','Diagonal wipe'],['pixel-dissolve','Pixelated changeover'],['distance-reveal','Distance-based reveal'],['squeeze','Horizontal squeeze changeover'],
 ]),
 ...group('effect',[
 ['underline','Underline draws beneath the headline'],['brackets','Corner brackets trace the visual area'],['orbit-ring','Short orbital stroke around the focal region'],['scan-line','Single scanning accent across the visual'],
 ['corner-label','Scene label slides into a corner'],['grid-reveal','Fine grid draws and fades'],['spotlight','Soft moving spotlight edge'],['echo-outline','Expanding rectangular outlines settle and fade'],
 ]),
 ...group('camera',[
 ['push-in','Eased forward move'],['pull-back','Eased reveal of wider context'],['pan-left','Lateral scan left'],['pan-right','Lateral scan right'],
 ['tilt-up','Vertical scan upward'],['tilt-down','Vertical scan downward'],['arc','Small curved drift'],['punch-in','Quick close-in move that settles'],
 ]),
];
export const presetIds=category=>MOTION_CATALOG.filter(p=>p.category===category).map(p=>p.id);
export const TRANSITION_FILTERS={slide:'smoothleft','slide-up':'smoothup',dissolve:'fade',wipe:'wipeleft','wipe-down':'wipedown','circle-open':'circleopen','circle-close':'circleclose',radial:'radial',diagonal:'diagtl','pixel-dissolve':'pixelize','distance-reveal':'distance',squeeze:'squeezeh'};
export function selectMotionPresets(scene,index,{seed='',kind,previous}={}) {
 let hash=2166136261;for(const ch of `${seed}:${scene.narration}:${index}`)hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
 const pick=(category,offset)=>presetIds(category)[(hash+offset)%presetIds(category).length];
 let textAnimation=presetIds('text').includes(scene.textAnimation)?scene.textAnimation:pick('text',0);
 if(textAnimation===previous?.textAnimation)textAnimation=presetIds('text')[(presetIds('text').indexOf(textAnimation)+1)%16];
 return {
  textAnimation,
  shotStyle:kind==='image'?(presetIds('composition').includes(scene.shotStyle)||scene.shotStyle==='full-bleed'?scene.shotStyle:index%2?pick('composition',3):'full-bleed'):'full-bleed',
  transition:index===0?'cut':scene.transition==='cut'||TRANSITION_FILTERS[scene.transition]?scene.transition:index%2?'slide':'cut',
  effectAnimation:scene.effectAnimation==='none'||presetIds('effect').includes(scene.effectAnimation)?scene.effectAnimation:index%3===1?pick('effect',5):'underline',
  cameraMove:kind==='image'?(scene.cameraMove==='hold'||presetIds('camera').includes(scene.cameraMove)?scene.cameraMove:pick('camera',2)):'hold',
 };
}
export function motionCatalogBrief(){return Object.fromEntries(['text','composition','transition','effect','camera'].map(category=>[category,MOTION_CATALOG.filter(p=>p.category===category).map(p=>`${p.id}: ${p.description}`)]));}
