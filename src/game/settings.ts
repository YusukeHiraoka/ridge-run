// プレイヤーが変えられる設定（音量・カメラの揺れ）。端末に保存して、次に開いたときも使う

const KEY = 'ridgerun.settings';

const defaults = { volume: 1, shake: 1 };

function load(): Partial<typeof defaults> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export const settings = { ...defaults, ...load() };

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 保存できなくても、今の間は効く
  }
}
