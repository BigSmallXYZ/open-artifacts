/** Entry point of the Docs editor page. */

// First: values kept under the names from before the rename move to their new keys before any module reads them.
import '@openartifactsai/runtime/legacy-storage';
import { loadLanguage } from './i18n/locale.ts';
import './styles.css';

const root = document.getElementById('root');
if (root === null) throw new Error('missing #root');

await loadLanguage();
const { render } = await import('./render.tsx');
render(root);
