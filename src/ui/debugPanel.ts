import { T, TUNING_GROUPS, type TuningKey } from '../config/tuning';

/** ?debug=1 の調整パネル。スライダーで T の値をその場で変える */
export class DebugPanel {
  private stats: HTMLElement;
  /** 見出しの横にボタンを足す */
  addButton: (label: string, fn: () => void) => void;

  constructor() {
    const defaults = { ...T };
    const root = document.createElement('div');
    root.style.cssText = `position: fixed; left: 8px; top: 8px; z-index: 10; width: min(290px, 42vw); max-height: calc(100% - 16px);
      overflow-y: auto; background: rgba(15,22,32,0.86); color: #e8eef5; font: 12px/1.35 sans-serif;
      border-radius: 10px; padding: 8px 10px; touch-action: pan-y; user-select: none;`;
    root.addEventListener('keydown', (e) => e.stopPropagation()); // スライダー操作でバイクが動かないように

    const head = document.createElement('div');
    head.style.cssText = 'display:flex; gap:6px; align-items:center; margin-bottom:4px;';
    const title = document.createElement('b');
    title.textContent = '調整パネル';
    title.style.flex = '1';
    const btn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'font-size:11px; padding:2px 6px;';
      b.onclick = fn;
      head.appendChild(b);
      return b;
    };
    head.appendChild(title);
    this.addButton = (label, fn) => head.insertBefore(btn(label, fn), title.nextSibling);
    const body = document.createElement('div');
    btn('値をコピー', () => {
      // 初期値から変えたものだけを書き出す（tuning.ts に貼り付けやすい形）
      const changed = (Object.keys(T) as TuningKey[]).filter((k) => T[k] !== defaults[k]).map((k) => `  ${k}: ${T[k]},`);
      void navigator.clipboard?.writeText(changed.join('\n') || '// 変更なし');
    });
    btn('初期値', () => {
      Object.assign(T, defaults);
      for (const el of body.querySelectorAll<HTMLInputElement>('input[data-k]')) el.dispatchEvent(new Event('sync'));
    });
    const fold = btn('－', () => {
      const hide = body.style.display !== 'none';
      body.style.display = hide ? 'none' : '';
      fold.textContent = hide ? '＋' : '－';
    });
    root.appendChild(head);

    this.stats = document.createElement('div');
    this.stats.style.cssText = 'font-family: ui-monospace, monospace; white-space: pre; color: #9fe39f; margin-bottom: 4px;';
    root.appendChild(this.stats);
    root.appendChild(body);

    for (const g of TUNING_GROUPS) {
      const det = document.createElement('details');
      if (g === TUNING_GROUPS[0]) det.open = true;
      const sum = document.createElement('summary');
      sum.textContent = g.name;
      sum.style.cssText = 'cursor:pointer; font-weight:700; padding:4px 0; color:#ffd58a;';
      det.appendChild(sum);
      for (const [key, label, min, max, step] of g.items) {
        const row = document.createElement('label');
        row.style.cssText = 'display:grid; grid-template-columns: 1fr 52px; gap: 0 6px; margin: 3px 0;';
        const name = document.createElement('span');
        name.textContent = label;
        const val = document.createElement('span');
        val.style.cssText = 'text-align:right; font-family: ui-monospace, monospace;';
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.dataset.k = key;
        input.style.cssText = 'grid-column: 1 / 3; width: 100%; margin: 0;';
        const sync = () => {
          input.value = String(T[key]);
          val.textContent = String(T[key]);
          val.style.color = T[key] !== defaults[key] ? '#ffb070' : '';
        };
        input.addEventListener('input', () => {
          T[key] = Number(input.value);
          // 同じ項目が別のグループにもあれば、そちらの表示もそろえる
          for (const el of body.querySelectorAll<HTMLInputElement>(`input[data-k="${key}"]`)) el.dispatchEvent(new Event('sync'));
        });
        input.addEventListener('sync', sync);
        sync();
        row.append(name, val, input);
        det.appendChild(row);
      }
      body.appendChild(det);
    }
    document.body.appendChild(root);
  }

  setStats(text: string) {
    this.stats.textContent = text;
  }
}
