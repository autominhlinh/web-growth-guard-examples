"""Generate tiny, disposable projects. Run once per target in an empty workspace."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

# Build only the projects generated here, in a fresh folder under your control.
SITE = 'https://example.invalid'
astro = {'astro': '7.5.5', '@astrojs/markdown-remark': '7.4.0', '@astrojs/sitemap': '3.7.8'}
groups = {
    'astro': ('group-a', dict(astro, **{'@astrojs/starlight': '0.43.4'})),
    'old': ('group-old', dict(astro, **{'@astrojs/sitemap': '3.7.7'})),
    'next': ('group-next', {'next': '16.5.3', 'react': '19.3.1', 'react-dom': '19.3.1', 'next-intl': '4.17.5'}),
    'nuxt': ('group-nuxt', {'nuxt': '4.7.1', '@nuxtjs/i18n': '10.8.0', 'vue': '3.5.48', 'vue-router': '5.7.7'})
}
groups['starlight'] = groups['astro']
groups['strict'] = groups['nuxt']

def write(root, name, text):
    target = root / name
    target.parent.mkdir(exist_ok=True, parents=True)
    with target.open('x', encoding='utf-8', newline='\n') as stream:
        stream.write(text.strip() + '\n')

def astro_site(root):
    write(root, 'astro.config.mjs', """
    import {defineConfig} from 'astro/config'
    import sitemap from '@astrojs/sitemap'
    export default defineConfig({
      site: 'https://example.invalid', trailingSlash: 'always',
      integrations: [sitemap()],
      i18n: {locales: ['en', 'fr'], defaultLocale: 'en', fallback: {fr:'en'},
        routing: {prefixDefaultLocale: false, fallbackType:'rewrite'}}
    })
    """)
    # Lantern is already translated. Map is deliberately still in English.
    for prefix, lang, title in [('', 'en', 'Lantern'), ('fr/', 'fr', 'Lanterne')]:
        write(root, f'src/pages/{prefix}index.astro', f"""
        <html lang="{lang}"><head><title>{title}</title>
        <link rel="canonical" href="https://example.invalid/{prefix}"/>
        <link rel="alternate" hreflang="en" href="https://example.invalid/"/>
        <link rel="alternate" hreflang="fr" href="https://example.invalid/fr/"/>
        </head><body><h1>{title}</h1></body></html>
        """)
    write(root, 'src/pages/guide/[slug].astro', """
---
export function getStaticPaths() { return [{params:{slug:'map'}}] }
---
<html lang="en"><head><title>Map</title>
<link rel="canonical" href="https://example.invalid/guide/map/"/>
</head><body><h1>Reading a map</h1></body></html>
    """)

def starlight(root):
    write(root, 'astro.config.mjs', """
    import {defineConfig} from 'astro/config'
    import starlight from '@astrojs/starlight'
    export default defineConfig({site:'https://example.invalid', trailingSlash:'always',
      integrations:[starlight({ title:'Field notes', pagefind:false, defaultLocale:'en',
        locales:{en:{label:'English'},fr:{label:'Français'}} })]})
    """)
    write(root, 'src/content.config.ts', """
    import { defineCollection } from 'astro:content'
    import { docsLoader } from '@astrojs/starlight/loaders'
    import { docsSchema } from '@astrojs/starlight/schema'
    export const collections = { docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }) }
    """)
    for path, title in [('en/lantern','Lantern'),('fr/lantern','Lanterne'),('en/map','Map')]:
        write(root, 'src/content/docs/' + path + '.md', f'---\ntitle: {title}\ndescription: {title} guide\n---\n\n{title}.')

def next_site(root):
    write(root, 'next.config.mjs', """
    import intl from 'next-intl/plugin'
    export default intl('./i18n/request.js')({
      output:'export', trailingSlash:true, experimental:{cpus:1}
    })
    """)
    write(root, 'i18n/request.js', """
    import {getRequestConfig} from 'next-intl/server'
    export default getRequestConfig(async ({requestLocale}) => {
      const locale = (await requestLocale) || 'en'
      return {locale, timeZone:'UTC', messages:{title:locale === 'fr' ? 'Lanterne' : 'Lantern'}}
    })
    """)
    write(root, 'app/[locale]/layout.js', """
    export function generateStaticParams(){return [{locale:'en'},{locale:'fr'}]}
    export default async function Layout({children,params}){
      return <html lang={(await params).locale}><body>{children}</body></html>
    }
    """)
    write(root, 'app/[locale]/page.js', """
    import Link from 'next/link'
    import {getTranslations, setRequestLocale} from 'next-intl/server'
    const links={en:'https://example.invalid/en/',fr:'https://example.invalid/fr/'}
    export async function generateMetadata({params}){
      const {locale}=await params
      const t=await getTranslations({locale})
      return {title:t('title'), alternates:{canonical:links[locale], languages:links}}
    }
    export default async function Page({params}){
      const {locale}=await params
      setRequestLocale(locale)
      const t=await getTranslations({locale})
      const other = locale === 'en' ? '/fr/' : '/en/'
      return <main><h1>{t('title')}</h1><Link id="next" href={other}>Switch language</Link></main>
    }
    """)

def nuxt_site(root, strict):
    write(root, 'nuxt.config.ts', """
    export default defineNuxtConfig({
      devtools:{enabled:false}, telemetry:false, compatibilityDate:'2026-01-01',
      modules:['@nuxtjs/i18n'],
      nitro: {prerender:{routes:['/en/lantern','/fr/lantern','/en/map','/fr/map'], crawlLinks:false}},
      i18n: {baseUrl:'https://example.invalid', defaultLocale:'en', strategy:'prefix',
        detectBrowserLanguage:false, experimental:{strictSeo:STRICT},
        locales:[{code:'en',language:'en'},{code:'fr',language:'fr'}]}
    })
    """.replace('STRICT', json.dumps(strict)))
    head = '' if strict else 'const head = useLocaleHead({seo:true})\nuseHead(() => head.value)'
    write(root, 'app/app.vue', '<script setup>\n' + head + '\n</script>\n<template><NuxtPage /></template>')
    write(root, 'app/pages/index.vue', '<template><main><h1>Field notes</h1></main></template>')
    for page, other, title, french in [('lantern','map','Lantern','Lanterne'), ('map','lantern','Map','Carte')]:
        write(root, f'app/pages/{page}.vue', """
<script setup>
const {locale} = useI18n()
const routeFor = useLocalePath()
const label = computed(() => locale.value === 'fr' ? 'FRENCH' : 'TITLE')
useHead(() => ({title:label.value}))
</script>
<template><main><h1>{{ label }}</h1>
<NuxtLink id="next" :to="routeFor('/OTHER')">Other guide</NuxtLink>
</main></template>
        """.replace('OTHER',other).replace('FRENCH',french).replace('TITLE',title))

def main(name):
    folder, deps = groups[name]
    group = Path(folder).resolve()
    if not group.exists():
        group.mkdir()
        write(group, 'package.json', json.dumps(dict(name=folder, private=True, type='module', dependencies=deps)))
        print('Review package.json and install inside', folder, 'then repeat this command.')
        return 2
    modules = group / 'node_modules'
    for package, version in deps.items():
        if json.loads((modules / package / 'package.json').read_text(encoding='utf-8'))['version'] != version:
            raise ValueError('Check the pinned version of ' + package)
    root = group / name
    root.mkdir()
    write(root, 'package.json', json.dumps(dict(name='lamp-'+name, private=True, type='module', dependencies=deps)))
    if name in ('nuxt', 'strict'):
        nuxt_site(root, name == 'strict')
        cmd = ['nuxt/bin/nuxt.mjs','generate']
    elif name == 'next':
        next_site(root)
        cmd = ['next/dist/bin/next','build','--webpack']
    else:
        (starlight if name == 'starlight' else astro_site)(root)
        cmd = ['astro/bin/astro.mjs','build']
    env = dict(os.environ, ASTRO_TELEMETRY_DISABLED='1', NEXT_TELEMETRY_DISABLED='1',
               NUXT_TELEMETRY_DISABLED='1', CI='1', NO_COLOR='1')
    return subprocess.run([shutil.which('node'), modules / cmd[0], *cmd[1:]], cwd=root,
                          env=env, timeout=180, check=False).returncode

if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
