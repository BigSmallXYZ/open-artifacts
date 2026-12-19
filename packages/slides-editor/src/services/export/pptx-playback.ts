/**
 * PresentationML `<p:transition>` and `<p:timing>` writers for PowerPoint export.
 */

import type { SlideAdvance, Transition, TransitionDetails } from '@openartifactsai/slides-core';

export interface PptxAnimationStep {
  shapeId: number;
  clickGroup: number;
  exit?: boolean;
  durationMs: number;
  delayMs: number;
}

/** Writes `<p:transition>` supporting classic + all 12 styled transitions + timed advance. */
export function buildTransitionXml(
  transition?: Transition,
  style?: TransitionDetails,
  advance?: SlideAdvance,
): string {
  const advAttr = advance ? ` advClick="1" advTm="${Math.round(advance * 1000)}"` : '';
  const speed = style?.ms && style.ms >= 900 ? 'slow' : style?.ms && style.ms <= 350 ? 'fast' : 'med';
  const dir = style?.from === 'left' ? 'l' : style?.from === 'top' ? 'u' : style?.from === 'bottom' ? 'd' : 'r';

  if (style?.as) {
    let inner = '<p:fade/>';
    switch (style.as) {
      case 'cover':
        inner = `<p:cover dir="${dir}"/>`;
        break;
      case 'uncover':
        inner = `<p:pull dir="${dir}"/>`;
        break;
      case 'wipe':
        inner = `<p:wipe dir="${dir}"/>`;
        break;
      case 'split':
        inner = `<p:split dir="${style.inward ? 'in' : 'out'}"/>`;
        break;
      case 'box':
        inner = '<p:zoom dir="in"/>';
        break;
      case 'diamond':
        inner = '<p:diamond/>';
        break;
      case 'circle':
        inner = '<p:circle/>';
        break;
      case 'clock':
        inner = '<p:wheel spokes="1"/>';
        break;
      case 'blinds':
        inner = '<p:blinds dir="horz"/>';
        break;
      case 'zoom':
        inner = '<p:zoom dir="out"/>';
        break;
      case 'cube':
        inner = `<p:push dir="${dir}"/>`;
        break;
      case 'black':
        inner = '<p:fade thruBlk="1"/>';
        break;
    }
    return `<p:transition spd="${speed}"${advAttr}>${inner}</p:transition>`;
  }

  if (transition === 'fade') return `<p:transition spd="med"${advAttr}><p:fade/></p:transition>`;
  if (transition === 'push') return `<p:transition spd="med"${advAttr}><p:push dir="l"/></p:transition>`;
  if (advAttr) return `<p:transition${advAttr}/>`;
  return '';
}

/** Writes PresentationML `<p:timing>` for click-ordered entrance/exit animations. */
export function buildTimingXml(steps: readonly PptxAnimationStep[]): string {
  if (steps.length === 0) return '';
  let ctnId = 1;
  const nextId = (): number => ctnId++;

  const groups = new Map<number, PptxAnimationStep[]>();
  for (const step of steps) {
    const arr = groups.get(step.clickGroup) ?? [];
    arr.push(step);
    groups.set(step.clickGroup, arr);
  }

  const orderedGroups = [...groups.entries()].sort((a, b) => a[0] - b[0]);
  const clickNodes: string[] = [];

  for (const [, groupSteps] of orderedGroups) {
    const childPars = groupSteps.map((step, idx) => {
      const presetClass = step.exit ? 'exit' : 'entr';
      const nodeType = idx === 0 ? 'clickEffect' : 'withEffect';
      const parId = nextId();
      const setId = nextId();
      const animId = nextId();
      const target = `<p:tgtEl><p:spTgt spid="${step.shapeId}"/></p:tgtEl>`;
      return (
        `<p:par><p:cTn id="${parId}" presetID="10" presetClass="${presetClass}" presetSubtype="0" fill="hold" nodeType="${nodeType}">` +
        `<p:stCondLst><p:cond delay="${Math.max(0, Math.round(step.delayMs))}"/></p:stCondLst>` +
        `<p:childTnLst>` +
        `<p:set><p:cBhvr><p:cTn id="${setId}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${target}` +
        `<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>` +
        `<p:to><p:strVal val="${step.exit ? 'hidden' : 'visible'}"/></p:to></p:set>` +
        `<p:animEffect transition="${step.exit ? 'out' : 'in'}" filter="fade"><p:cBhvr>` +
        `<p:cTn id="${animId}" dur="${Math.max(200, Math.round(step.durationMs))}"/>${target}</p:cBhvr></p:animEffect>` +
        `</p:childTnLst></p:cTn></p:par>`
      );
    });
    const groupParId = nextId();
    clickNodes.push(
      `<p:par><p:cTn id="${groupParId}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>${childPars.join('')}</p:childTnLst></p:cTn></p:par>`,
    );
  }

  const rootId = nextId();
  const seqId = nextId();
  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="${rootId}" dur="indefinite" restart="never" nodeType="tmRoot">` +
    `<p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="${seqId}" dur="indefinite" nodeType="mainSeq">` +
    `<p:childTnLst>${clickNodes.join('')}</p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>` +
    `</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`
  );
}
