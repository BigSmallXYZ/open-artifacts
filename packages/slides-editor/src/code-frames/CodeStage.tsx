/**
 * Live and static renderer for code frames (`<x-embed>` calling `frame(...)`).
 *
 * Plays inside a sandboxed blob worker in edit/present mode, stops immediately
 * with an accessible notice if rapid flashing is detected, and captures stills
 * for thumbnails, exports, and reduced-motion viewers.
 */

import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { readPx, type EmbedNode } from '@openartifactsai/slides-core';
import { uiText } from '../i18n/locale.ts';
import { drawCodeFrameStill, startCodeFrame } from './host.ts';
import { applyWordPoses, measureSlideWordBoxes } from './words.ts';

interface CodeStageProps {
  node: EmbedNode;
  slideId: string;
  sceneJs: string;
  mode: 'edit' | 'thumb' | 'present' | 'export';
  style: CSSProperties;
  frameProps: HTMLAttributes<HTMLDivElement>;
}

export function CodeStage({ node, slideId, sceneJs, mode, style, frameProps }: CodeStageProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [flashed, setFlashed] = useState(false);
  const [stillUrl, setStillUrl] = useState<string | null>(null);
  const width = readPx(node.style.width) ?? 960;
  const height = readPx(node.style.height) ?? 540;
  const reducedMotion =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stillOnly = mode === 'thumb' || mode === 'export' || reducedMotion;

  useEffect(() => {
    setFlashed(false);
    if (!stillOnly) return;
    let active = true;
    void drawCodeFrameStill({ width, height, sceneJs, html: node.html, slideId, time: 0 }).then((url) => {
      if (active) setStillUrl(url);
    });
    return () => {
      active = false;
    };
  }, [stillOnly, width, height, sceneJs, node.html, slideId]);

  useEffect(() => {
    if (stillOnly || flashed || !canvasRef.current) return;
    const slideRoot = hostRef.current?.closest<HTMLElement>('.open-artifacts-slide') ?? null;
    const handle = startCodeFrame({
      canvas: canvasRef.current,
      width,
      height,
      sceneJs,
      html: node.html,
      slideId,
      playing: mode === 'present' || mode === 'edit',
      getBoxes: () => measureSlideWordBoxes(slideRoot),
      onPoses: (poses) => {
        if (mode === 'present') applyWordPoses(slideRoot, poses);
      },
      onFlash: () => setFlashed(true),
    });
    return () => handle.dispose();
  }, [stillOnly, flashed, width, height, sceneJs, node.html, slideId, mode]);

  return (
    <div
      ref={hostRef}
      {...frameProps}
      aria-label={node.ariaLabel || uiText('Code frame')}
      style={{ ...style, overflow: 'hidden' }}
    >
      {flashed ? (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#1a1a1a',
            color: '#f5f5f5',
            textAlign: 'center',
            fontSize: 22,
            gap: 8,
          }}
        >
          <strong>{uiText('Animation stopped because it was flashing')}</strong>
          <span style={{ opacity: 0.8, fontSize: 18 }}>
            {uiText('Ask the agent to slow it down or soften the contrast.')}
          </span>
        </div>
      ) : stillOnly ? (
        stillUrl ? (
          <img src={stillUrl} alt={node.ariaLabel ?? ''} style={{ width: '100%', height: '100%', display: 'block', objectFit: 'fill' }} />
        ) : null
      ) : (
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
        />
      )}
    </div>
  );
}
