# -*- coding: utf-8 -*-
"""Verify new features: BMR module + 临时记录 (quick macro entry)."""
import sys
from playwright.sync_api import sync_playwright
try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

BASE = 'http://localhost:8266/'
results, errs = [], []

def check(n, ok, d=''):
    results.append((n, bool(ok), d))
    print(('PASS' if ok else 'FAIL') + f'  {n}' + (f'  — {d}' if d else ''))

# set br_weight with offsets-from-today, computed in-browser
SET_W = """(offsets) => {
  const m = {};
  for (const [off, val] of offsets) {
    const d = new Date(); d.setDate(d.getDate() + off);
    const k = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    m[k] = val;
  }
  localStorage.setItem('br_weight', JSON.stringify(m));
}"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        pg = b.new_context(viewport={'width': 390, 'height': 844}).new_page()
        pg.set_default_timeout(12000)
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
        pg.goto(BASE); pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('#page-today .ov-kcal')

        # ---- 临时记录: add via meal menu ----
        before = pg.locator('#page-today .ov-kcal-num').inner_text()
        pg.locator('#page-today .meal', has_text='早餐').locator('.icon-btn').click()
        pg.wait_for_selector('.sheet-backdrop.open .menu')
        pg.locator('.sheet .menu-item', has_text='临时记录').click()
        pg.wait_for_selector('.sheet .grid-3 input')
        gi = pg.locator('.sheet .grid-3 input')
        gi.nth(0).fill('20'); gi.nth(1).fill('30'); gi.nth(2).fill('10')  # P/C/F
        pg.wait_for_timeout(150)
        live = pg.locator('.sheet .qty-kcal-num').inner_text()
        check('F1. 临时记录实时热量 4P+4C+9F=290', live.strip() == '290', f'live={live}')
        pg.locator('.sheet .qty-actions .btn-primary').click()
        pg.wait_for_selector('.sheet-backdrop', state='detached')
        pg.wait_for_timeout(200)
        after = pg.locator('#page-today .ov-kcal-num').inner_text()
        check('F2. 临时记录加入后当日热量 +290', int(after) - int(before) == 290, f'{before}->{after}')
        temp_tag = pg.locator('#page-today .meal', has_text='早餐').locator('.entry .entry-grams.temp', has_text='临时').count()
        check('F3. 条目显示「临时」标签', temp_tag >= 1)

        # ---- 临时记录: edit ----
        pg.locator('#page-today .meal', has_text='早餐').locator('.entry').first.click()
        pg.wait_for_selector('.sheet-backdrop.open')
        title = pg.locator('.sheet .sheet-title').inner_text()
        pval = pg.locator('.sheet .grid-3 input').nth(0).input_value()
        check('F4. 点临时条目进入「编辑临时记录」且回填P=20', '编辑临时记录' in title and pval.strip() == '20', f'title={title} p={pval}')
        pg.locator('.sheet .grid-3 input').nth(0).fill('25')  # P 20->25 => +20 kcal
        pg.locator('.sheet .qty-actions .btn-primary', has_text='保存').click()
        pg.wait_for_selector('.sheet-backdrop', state='detached')
        pg.wait_for_timeout(200)
        after2 = pg.locator('#page-today .ov-kcal-num').inner_text()
        check('F5. 编辑临时记录 P 20->25 当日热量 +20', int(after2) - int(after) == 20, f'{after}->{after2}')

        # ---- FAB picker has quick button ----
        pg.click('#fab')
        pg.wait_for_selector('.sheet-backdrop.open .picker')
        qb = pg.locator('.sheet .picker .btn', has_text='临时记录').count()
        check('F6. FAB 选食物面板含「临时记录」入口', qb >= 1)
        pg.keyboard.press('Escape'); pg.locator('.sheet-backdrop').click(position={'x': 5, 'y': 5})
        pg.wait_for_timeout(300)

        # ---- BMR main: avg of last-5-day weights ----
        pg.evaluate(SET_W, [[0, 80.0], [-1, 80.0], [-2, 80.0]])
        pg.reload(); pg.wait_for_load_state('networkidle')
        pg.click('.tab[data-tab="stats"]')
        pg.wait_for_selector('#page-stats .bmr-num')
        bmr = pg.locator('#page-stats .bmr-num').inner_text()
        # 10*80 + 6.25*183 - 5*24 + 5 = 1828.75 -> 1829
        check('B1. BMR 近5天均值80kg => 1829', bmr.strip() == '1829', f'bmr={bmr}')

        # ---- BMR fallback: only an old weight (outside 5-day window) ----
        pg.evaluate(SET_W, [[-12, 75.0]])
        pg.reload(); pg.wait_for_load_state('networkidle')
        pg.click('.tab[data-tab="stats"]')
        pg.wait_for_selector('#page-stats .bmr-num')
        bmr2 = pg.locator('#page-stats .bmr-num').inner_text()
        note2 = pg.locator('#page-stats .card', has_text='基础代谢').locator('.hint').inner_text()
        # 10*75 + 1143.75 - 120 + 5 = 1778.75 -> 1779
        check('B2. BMR 回退到最近一次体重75 => 1779 且注明「最近一次」', bmr2.strip() == '1779' and '最近一次' in note2, f'bmr={bmr2} note={note2}')

        # ---- BMR none ----
        pg.evaluate("() => localStorage.setItem('br_weight','{}')")
        pg.reload(); pg.wait_for_load_state('networkidle')
        pg.click('.tab[data-tab="stats"]')
        pg.wait_for_selector('#page-stats .card:has-text("基础代谢")')
        none_txt = pg.locator('#page-stats .card', has_text='基础代谢').inner_text()
        check('B3. 无体重时提示先记录', '先记录体重' in none_txt, none_txt.replace(chr(10), ' '))

        check('Z. 全程无 console 报错', len(errs) == 0, '; '.join(errs[:4]))
        b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f'\n{passed}/{len(results)} feature checks passed')
    if errs: print('console errors:', errs[:6])
    sys.exit(0 if passed == len(results) else 1)

if __name__ == '__main__':
    main()
