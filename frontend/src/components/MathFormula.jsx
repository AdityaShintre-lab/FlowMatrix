import React, { useEffect, useMemo, useState } from 'react';

let katexPromise;
function loadKatex() {
  if (!katexPromise) {
    katexPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([module]) => module.default).catch((error) => {
      katexPromise = null;
      throw error;
    });
  }
  return katexPromise;
}

export default function MathFormula({ tex, displayMode = false, className = '' }) {
  const [katex, setKatex] = useState(null);

  useEffect(() => {
    let active = true;
    loadKatex().then((loaded) => {
      if (active) setKatex(loaded);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const html = useMemo(() => {
    if (!tex || !katex) return '';
    try {
      return katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return '';
    }
  }, [tex, displayMode, katex]);

  if (!html) return <span className={className}>{tex}</span>;
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
