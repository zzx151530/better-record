# -*- coding: utf-8 -*-
"""Headless verification of Better Record against the §7 acceptance checklist.
Run via: python tools/with_server.py-style helper, or standalone with a server on :8123.
"""
import sys, json, io
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8123/'
results = []
console_errors = []

def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS' if ok else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail else ''))

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.set_default_timeout(9000)
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console_errors.append('PAGEERROR: ' + str(e)))

        # A. load
        page.goto(BASE)
        page.wait_for_load_state('networkidle')
        page.wait_for_selector('#page-today .ov-kcal', timeout=9000)
        check('A. 应用加载 (今天页渲染)', page.locator('.tabbar').is_visible())

        # SW registered & controlling
        try:
            page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller", timeout=6000)
            check('A2. Service Worker 已接管', True)
        except Exception:
            # fallback: reload once so SW takes control
            page.reload(); page.wait_for_load_state('networkidle')
            ctrl = page.evaluate("!!(navigator.serviceWorker && navigator.serviceWorker.controller)")
            check('A2. Service Worker 已接管', ctrl)

        # B. seed foods
        page.click('.tab[data-tab="foods"]')
        page.wait_for_selector('#page-foods .food-card')
        names = page.locator('#page-foods .food-card-name').all_inner_texts()
        check('B. 种子食物存在 (鸡胸肉/熟米饭/鸡蛋)',
              all(any(n in x for x in names) for n in ['鸡胸肉', '熟米饭', '鸡蛋']), str(names))
        groups = page.locator('#page-foods .list-group').all_inner_texts()
        check('B2. 收藏分组置顶', '收藏' in groups, str(groups))

        # C. goals via gear
        page.click('.tab[data-tab="today"]')
        page.wait_for_selector('#page-today .overview .icon-btn')
        page.click('#page-today .overview .icon-btn')
        page.wait_for_selector('.sheet-backdrop.open .goals-form')
        gi = page.locator('.sheet .goals-form input')
        gi.nth(0).fill('2000'); gi.nth(1).fill('120'); gi.nth(2).fill('200'); gi.nth(3).fill('60')
        page.click('.sheet .goals-form .btn-primary')
        page.wait_for_selector('.sheet-backdrop', state='detached')
        tgt = page.locator('#page-today .ov-kcal-target').inner_text()
        check('C. 设置每日目标 -> 显示 2000', '2000' in tgt, tgt)

        # D. record entry: 鸡胸肉 200g lunch
        page.click('#fab')
        page.wait_for_selector('.sheet-backdrop.open .picker')
        page.locator('.sheet .food-row', has_text='鸡胸肉').first.click()
        page.wait_for_selector('.sheet .grams-input')
        page.fill('.sheet .grams-input', '200')
        page.click('.sheet .chip[data-meal="lunch"]')
        live = page.locator('.sheet .qty-kcal-num').inner_text()
        page.click('.sheet .qty-actions .btn-primary')
        page.wait_for_selector('.sheet-backdrop', state='detached')
        page.wait_for_timeout(200)
        kcal = page.locator('#page-today .ov-kcal-num').inner_text()
        check('D. 记录鸡胸肉200g -> 当日热量=236', kcal.strip() == '236', f'live={live}, total={kcal}')
        lunch_has = page.locator('#page-today .meal', has_text='午餐').locator('.entry', has_text='鸡胸肉').count()
        check('D2. 午餐分组出现该条目', lunch_has >= 1)
        fill_w = page.evaluate("getComputedStyle(document.querySelector('#page-today .ov-bars .fill')).width")
        check('D3. 进度条有宽度', fill_w not in ('0px', 'auto', ''), fill_w)

        # E. workout-day bonus
        page.click('#page-today .workout .switch')
        page.wait_for_timeout(250)
        tgt2 = page.locator('#page-today .ov-kcal-target').inner_text()
        badge = page.locator('#page-today .bonus-badge').first.inner_text() if page.locator('#page-today .bonus-badge').count() else ''
        remain = page.locator('#page-today .ov-remain').inner_text()
        check('E. 健身日开 -> 目标=2300', '2300' in tgt2, tgt2)
        check('E2. 显示 +300 训练 徽标', '300' in badge and '训练' in badge, badge)
        check('E3. 剩余可吃重算 (2300-236=2064)', '2064' in remain, remain)
        # toggle off
        page.click('#page-today .workout .switch')
        page.wait_for_timeout(250)
        tgt3 = page.locator('#page-today .ov-kcal-target').inner_text()
        check('E4. 健身日关 -> 回到 2000', '2000' in tgt3 and '2300' not in tgt3, tgt3)
        # back on + select type + 4 stars
        page.click('#page-today .workout .switch')
        page.wait_for_timeout(250)
        page.locator('#page-today .type-row .chip:not(.add)').first.click()
        page.wait_for_timeout(100)
        page.locator('#page-today .stars .star').nth(3).click()
        page.wait_for_timeout(100)
        stars_on = page.locator('#page-today .stars .star.on').count()
        types_active = page.locator('#page-today .type-row .chip.active').count()
        check('E5. 多选训练部位 + 4 星', stars_on == 4 and types_active >= 1, f'stars_on={stars_on}, types={types_active}')

        # F. persistence across reload
        page.reload(); page.wait_for_load_state('networkidle')
        page.wait_for_selector('#page-today .workout')
        sw_checked = page.locator('#page-today .workout .switch-input').is_checked()
        page.wait_for_timeout(200)
        stars_on2 = page.locator('#page-today .stars .star.on').count()
        types_active2 = page.locator('#page-today .type-row .chip.active').count()
        entry_after = page.locator('#page-today .meal', has_text='午餐').locator('.entry', has_text='鸡胸肉').count()
        tgt_after = page.locator('#page-today .ov-kcal-target').inner_text()
        check('F. 重载后健身日/星级/部位/条目/目标均持久化',
              sw_checked and stars_on2 == 4 and types_active2 >= 1 and entry_after >= 1 and '2300' in tgt_after,
              f'sw={sw_checked} stars={stars_on2} types={types_active2} entry={entry_after} tgt={tgt_after}')

        # G. favorite toggle + +1份 quick add
        page.click('.tab[data-tab="foods"]')
        page.wait_for_selector('#page-foods .food-card')
        rice = page.locator('#page-foods .food-card', has_text='熟米饭').first
        rice.locator('.star-btn').click()
        page.wait_for_timeout(250)
        # 鸡蛋 quick record via +1份 (serving=50 -> 72 kcal)
        page.locator('#page-foods .food-card', has_text='鸡蛋').first.locator('.btn-primary', has_text='记录').click()
        page.wait_for_selector('.sheet .grams-input')
        # initial grams should equal serving 50
        g0 = page.locator('.sheet .grams-input').input_value()
        page.click('.sheet .qty-actions .btn-primary')
        page.wait_for_selector('.sheet-backdrop', state='detached')
        check('G. 快速份量初始=1份(50g)', g0.strip() == '50', g0)

        # H. copy yesterday -> today
        page.click('.tab[data-tab="today"]')
        page.wait_for_selector('#page-today .date-nav')
        page.locator('#page-today .nav-arrow').first.click()  # prev -> yesterday
        page.wait_for_timeout(200)
        page.click('#fab')
        page.wait_for_selector('.sheet-backdrop.open .picker')
        page.locator('.sheet .food-row', has_text='熟米饭').first.click()
        page.wait_for_selector('.sheet .grams-input')
        page.fill('.sheet .grams-input', '150')
        page.click('.sheet .qty-actions .btn-primary')
        page.wait_for_selector('.sheet-backdrop', state='detached')
        page.click('#page-today .today-jump')  # back to today
        page.wait_for_timeout(200)
        before_entries = page.locator('#page-today .entry').count()
        page.locator('#page-today .day-actions .btn', has_text='复制昨天').click()
        page.wait_for_selector('.dialog-backdrop.open')
        page.locator('.dialog .btn-primary').click()
        page.wait_for_timeout(300)
        after_entries = page.locator('#page-today .entry').count()
        check('H. 复制昨天到今天 (条目增加)', after_entries > before_entries, f'{before_entries}->{after_entries}')

        # I. meal template save + apply
        page.locator('#page-today .meal', has_text='午餐').locator('.icon-btn').click()
        page.wait_for_selector('.sheet-backdrop.open .menu')
        page.locator('.sheet .menu-item', has_text='存为常用餐').click()
        page.wait_for_selector('.dialog-backdrop.open .dialog-input')
        page.fill('.dialog .dialog-input', '测试增肌午餐')
        page.locator('.dialog .btn-primary').click()
        page.wait_for_timeout(300)
        before_t = page.locator('#page-today .entry').count()
        page.locator('#page-today .day-actions .btn', has_text='常用餐').click()
        page.wait_for_selector('.sheet-backdrop.open .tpl-list')
        page.locator('.sheet .tpl-row', has_text='测试增肌午餐').locator('.btn-primary').click()
        page.wait_for_timeout(300)
        after_t = page.locator('#page-today .entry').count()
        check('I. 常用餐模板 存+用 (条目增加)', after_t > before_t, f'{before_t}->{after_t}')

        # J. stats charts + weight
        page.click('.tab[data-tab="stats"]')
        page.wait_for_selector('#page-stats svg.chart')
        check('J. 营养趋势图渲染', page.locator('#page-stats svg.chart').count() >= 1)
        page.locator('#page-stats .chip-row.seg .chip', has_text='30天').click()
        page.wait_for_timeout(150)
        page.locator('#page-stats .chip-row.seg .chip', has_text='蛋白').click()
        page.wait_for_timeout(150)
        check('J2. 切换 30天/蛋白 指标无崩溃', page.locator('#page-stats svg.chart').count() >= 1 and not console_errors)
        page.fill('#page-stats .weight-input-row .input', '70.5')
        page.locator('#page-stats .weight-input-row .btn-primary').click()
        page.wait_for_timeout(250)
        latest = page.locator('#page-stats .weight-num').inner_text()
        check('J3. 记录体重 70.5', '70.5' in latest, latest)
        # inject yesterday weight to test curve + delta
        page.evaluate("""() => {
          const m = JSON.parse(localStorage.getItem('br_weight')||'{}');
          const d = new Date(); d.setDate(d.getDate()-1);
          const k = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
          m[k]=69.0; localStorage.setItem('br_weight', JSON.stringify(m));
        }""")
        page.reload(); page.wait_for_load_state('networkidle')
        page.click('.tab[data-tab="stats"]')
        page.wait_for_selector('#page-stats .weight-delta')
        delta = page.locator('#page-stats .weight-delta').inner_text()
        wpts = page.locator('#page-stats svg.chart circle').count()
        check('J4. 体重曲线 2 点 + 增减显示', wpts >= 2 and ('1.5' in delta), f'pts={wpts} delta={delta}')

        # K. export -> clear -> import round trip
        page.click('.tab[data-tab="today"]'); page.wait_for_timeout(150)
        total_before = page.locator('#page-today .ov-kcal-num').inner_text()
        page.click('.tab[data-tab="settings"]')
        page.wait_for_selector('#page-settings')
        with page.expect_download() as di:
            page.locator('#page-settings .btn', has_text='导出备份').click()
        dl = di.value
        dl_path = dl.path()
        with open(dl_path, 'r', encoding='utf-8') as fh:
            backup = json.load(fh)
        has_keys = 'data' in backup and 'br_foods' in backup['data'] and 'images' in backup
        check('K. 导出 JSON 结构正确 (data+images)', has_keys, list(backup.keys()))
        # clear all
        page.evaluate("""async () => {
          localStorage.clear();
          await new Promise(r => { const q = indexedDB.deleteDatabase('br_images'); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
        }""")
        page.reload(); page.wait_for_load_state('networkidle')
        page.click('.tab[data-tab="today"]'); page.wait_for_timeout(200)
        cleared_total = page.locator('#page-today .ov-kcal-num').inner_text()
        check('K2. 清空后当日热量归零', cleared_total.strip() == '0', cleared_total)
        # import
        page.click('.tab[data-tab="settings"]')
        page.wait_for_selector('#page-settings input[type=file]', state='attached')
        page.set_input_files('#page-settings input[type=file]', dl_path)
        page.wait_for_selector('.dialog-backdrop.open')
        page.locator('.dialog .btn', has_text='导入').click()  # 导入确认为 danger 按钮
        page.wait_for_load_state('networkidle')  # reload happens
        page.wait_for_timeout(900)
        page.wait_for_selector('#page-today .ov-kcal', timeout=9000)
        page.click('.tab[data-tab="today"]'); page.wait_for_timeout(200)
        total_after = page.locator('#page-today .ov-kcal-num').inner_text()
        check('K3. 导入后数据完整恢复 (当日热量一致)', total_after.strip() == total_before.strip(), f'{total_before}->{cleared_total}->{total_after}')

        # L. offline
        try:
            page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller", timeout=4000)
        except Exception:
            pass
        ctx.set_offline(True)
        try:
            page.reload(); page.wait_for_load_state('domcontentloaded')
            offline_ok = page.locator('.tabbar').is_visible() and page.locator('#fab').count() >= 1
        except Exception as e:
            offline_ok = False
        ctx.set_offline(False)
        check('L. 断网后仍可加载 (SW 缓存)', offline_ok)

        # M. console errors
        check('M. 全程无 console 报错', len(console_errors) == 0, '; '.join(console_errors[:5]))

        page.screenshot(path='tools/_verify_today.png', full_page=True)
        browser.close()

    print('\n===== SUMMARY =====')
    passed = sum(1 for _, ok, _ in results if ok)
    for name, ok, detail in results:
        print(('PASS' if ok else 'FAIL') + f'  {name}')
    print(f'\n{passed}/{len(results)} checks passed')
    if console_errors:
        print('\nConsole errors:')
        for e in console_errors[:20]:
            print('  -', e)
    sys.exit(0 if passed == len(results) else 1)

if __name__ == '__main__':
    main()
