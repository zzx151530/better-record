# -*- coding: utf-8 -*-
"""Real round-trip test of GitHub sync against the private repo (throwaway path)."""
import os, sys
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

BASE = 'http://localhost:8255/'
TOKEN = os.environ.get('GH_TOKEN', '')
results = []
errs = []

def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS' if ok else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail else ''))

CFG_JS = """(t) => {
  localStorage.setItem('br_sync', JSON.stringify({
    token: t, owner: 'zzx151530', repo: 'better-record-data',
    path: 'br-data-test.json', branch: 'main', auto: false
  }));
}"""

def main():
    if not TOKEN:
        print('FAIL  no GH_TOKEN in env'); sys.exit(1)
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.set_default_timeout(15000)
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))

        pg.goto(BASE); pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('#page-today .ov-kcal')

        # inject sync config + a distinctive goal marker
        pg.evaluate(CFG_JS, TOKEN)
        pg.evaluate("() => localStorage.setItem('br_goals', JSON.stringify({kcal:1777,p:111,c:222,f:55,workoutBonus:{kcal:300,p:0,c:0,f:0},applyBonusOnWorkout:true}))")
        pg.reload(); pg.wait_for_load_state('networkidle')

        # settings -> test connection
        pg.click('.tab[data-tab="settings"]')
        pg.wait_for_selector('.sync-status')
        pg.locator('#page-settings .btn', has_text='测试连接').click()
        pg.wait_for_selector('.toast.show')
        pg.wait_for_timeout(300)
        t1 = pg.locator('.toast').inner_text()
        check('S1. 测试连接成功', '成功' in t1, t1)

        # push
        pg.locator('#page-settings .btn', has_text='立即上传').click()
        pg.wait_for_timeout(2500)
        t2 = pg.locator('.toast').inner_text()
        check('S2. 立即上传到 GitHub', '已上传' in t2, t2)

        # clear everything locally, then re-inject only the sync cfg, then pull
        pg.evaluate("""async () => {
          localStorage.clear();
          await new Promise(r => { const q = indexedDB.deleteDatabase('br_images'); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
        }""")
        pg.reload(); pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('#page-today .ov-kcal')
        cleared = pg.evaluate("() => JSON.parse(localStorage.getItem('br_goals')||'{}').kcal || null")
        check('S3. 清空后本地目标已丢失', cleared != 1777, f'kcal={cleared}')

        pg.evaluate(CFG_JS, TOKEN)
        pg.reload(); pg.wait_for_load_state('networkidle')
        pg.click('.tab[data-tab="settings"]')
        pg.wait_for_selector('.sync-status')
        pg.locator('#page-settings .btn', has_text='从云端拉取').click()
        pg.wait_for_selector('.dialog-backdrop.open')
        pg.locator('.dialog .btn', has_text='拉取').click()
        pg.wait_for_timeout(2500)
        restored = pg.evaluate("() => JSON.parse(localStorage.getItem('br_goals')||'{}').kcal || null")
        check('S4. 从云端拉取恢复数据 (kcal=1777)', restored == 1777, f'kcal={restored}')

        # auto toggle persists
        pg.click('.tab[data-tab="settings"]'); pg.wait_for_timeout(200)
        sw = pg.locator('#page-settings .sync-help').first  # ensure section present
        toggle = pg.locator('#page-settings').get_by_text('自动同步', exact=True)
        # click the switch next to 自动同步
        pg.locator('#page-settings label.switch-row', has_text='自动同步').locator('.switch').click()
        pg.wait_for_timeout(200)
        auto1 = pg.evaluate("() => JSON.parse(localStorage.getItem('br_sync')||'{}').auto")
        check('S5. 自动同步开关写入配置', auto1 == True, f'auto={auto1}')

        check('S6. 全程无 console 报错', len(errs) == 0, '; '.join(errs[:4]))
        b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f'\n{passed}/{len(results)} sync checks passed')
    if errs:
        print('console errors:', errs[:6])
    sys.exit(0 if passed == len(results) else 1)

if __name__ == '__main__':
    main()
