// バイク（架空）。今は1台だけ。マイルストーン6で5台に増やす
export const BIKES: Record<string, { name: string }> = {
  trail: { name: 'トレール 250' },
};
export const bikeName = (id: string) => BIKES[id]?.name ?? id;
