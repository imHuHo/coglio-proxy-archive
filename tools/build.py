#!/usr/bin/env python3
"""Prepara i pacchetti a partire da web/:
   dist/coglio-proxy-archive.html   pagina unica (anteprima / uso immediato)
   electron/web  e  capacitor/www   copie dei file web per i wrapper
"""
import os, shutil, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
web = os.path.join(root, 'web')
rd = lambda f: open(os.path.join(web, f), encoding='utf-8').read()
css, core, app = rd('style.css'), rd('core.js'), rd('app.js')
extra = {n: rd(n) for n in ('version.js', 'changelog.js', 'pdf.js', 'proxy.js', 'search.js', 'cards.js', 'bracket.js', 'mpc.js', 'analysis.js', 'pescher.js', 'pescher-ui.js', 'community.js', 'community-ui.js', 'chat-ui.js', 'community-config.js', 'sync-config.js', 'sync.js', 'builder.js', 'cardrender.js', 'designer.js')}
for name, src in [('core.js', core), ('app.js', app)] + list(extra.items()):
    assert '</script' not in src.lower(), name
fonts = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&family=Syne:wght@700;800&display=swap'
single = f'''<title>Coglio Proxy Archive</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="{fonts}">
<style>
{css}
</style>
<div id="app"></div>
<div id="toast" role="status" aria-live="polite" hidden></div>
<script>
{extra['version.js']}
</script>
<script>
{extra['changelog.js']}
</script>
<script>
{core}
</script>
<script>
{extra['pdf.js']}
</script>
<script>
{extra['proxy.js']}
</script>
<script>
{extra['search.js']}
</script>
<script>
{extra['cards.js']}
</script>
<script>
{extra['bracket.js']}
{extra['mpc.js']}
{extra['analysis.js']}
{extra['pescher.js']}
</script>
<script>
{extra['community.js']}
</script>
<script>
{extra['sync-config.js']}
</script>
<script>
{extra['community-config.js']}
</script>
<script>
{extra['sync.js']}
</script>
<script>
{app}
</script>
<script>
{extra['builder.js']}
</script>
<script>
{extra['cardrender.js']}
</script>
<script>
{extra['designer.js']}
</script>
<script>
{extra['pescher-ui.js']}
</script>
<script>
{extra['community-ui.js']}
</script>
<script>
{extra['chat-ui.js']}
</script>
'''
bundle = os.path.join(web, 'risorse.json')
if os.path.exists(bundle):  # nella pagina unica non c'è un file da scaricare: le risorse stanno dentro
    import json
    tag = '<script>\n' + extra['designer.js']
    assert tag in single
    single = single.replace(tag, '<script>window.CPA_BUNDLE = ' + json.dumps(open(bundle, encoding='utf-8').read()).replace('</', '<\\/') + ';</script>\n' + tag, 1)
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
open(os.path.join(root, 'dist', 'coglio-proxy-archive.html'), 'w', encoding='utf-8').write(single)
for dest in ('electron/web', 'capacitor/www'):
    d = os.path.join(root, dest)
    shutil.rmtree(d, ignore_errors=True)
    shutil.copytree(web, d, ignore=shutil.ignore_patterns('packs', 'data'))  # cornici e indice MPC si scaricano da GitHub Pages; le app usano l'API MPC live
print('build ok:', len(single), 'byte nella pagina unica')
