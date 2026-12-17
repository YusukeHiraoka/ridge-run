// 遊べるコースの一覧と、選んでいるコース（端末に記憶）

import { testCourse } from './test';
import { forestCourse } from './forest';
import { desertCourse } from './desert';
import type { CourseData } from './types';

export const COURSES: CourseData[] = [testCourse, forestCourse, desertCourse];

const KEY = 'ridgerun.course';

/** 選んでいるコース（覚えていなければ最初のコース）。baseId で覚えるので、バージョンが上がっても同じコースのまま */
export function selectedCourse(): CourseData {
  let id: string | null = null;
  try {
    id = localStorage.getItem(KEY);
  } catch {
    // 読めなくても最初のコースで遊べる
  }
  return COURSES.find((c) => c.baseId === id) ?? COURSES[0];
}

export function selectCourse(c: CourseData) {
  try {
    localStorage.setItem(KEY, c.baseId);
  } catch {
    // 保存できなくても今回は選んだコースで始める
  }
}
