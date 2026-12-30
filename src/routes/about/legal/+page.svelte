<script lang="ts">
    import { onMount } from 'svelte';
    import { SITE_NAME, DEFAULT_OG_IMAGE, canonical } from '$lib/seo';
    import { legalDocs, CONTACT_EMAIL, CONTACT_PHONE } from '$lib/legalContent';

    let active = $state(legalDocs[0].id);

    onMount(() => {
        const hash = window.location.hash.slice(1);
        if (legalDocs.find(d => d.id === hash)) active = hash;
    });

    function setTab(id: string) {
        active = id;
        history.replaceState(null, '', '#' + id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const doc = $derived(legalDocs.find(d => d.id === active)!);
</script>

<svelte:head>
    <title>מסמכים משפטיים — תנאי שימוש ופרטיות | {SITE_NAME}</title>
    <meta name="description" content="תנאי שימוש, מדיניות פרטיות ו‑Cookies, תקנון האתר והצהרת נגישות של יוצאים לחירות." />
    <link rel="canonical" href={canonical('/about/legal')} />
    <meta name="robots" content="index, follow" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content={SITE_NAME} />
    <meta property="og:title" content="מסמכים משפטיים — תנאי שימוש ופרטיות | {SITE_NAME}" />
    <meta property="og:url" content={canonical('/about/legal')} />
    <meta property="og:image" content={DEFAULT_OG_IMAGE} />
    <meta property="og:locale" content="he_IL" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content={DEFAULT_OG_IMAGE} />
</svelte:head>

<div class="legal" dir="rtl">
    <header class="head">
        <h1>מסמכים משפטיים</h1>
        <p>תנאי שימוש, מדיניות פרטיות ו‑Cookies, תקנון האתר והצהרת נגישות</p>
    </header>

    <nav class="tabs" aria-label="בחירת מסמך">
        {#each legalDocs as d}
            <button class:active={active === d.id} onclick={() => setTab(d.id)}>
                <span aria-hidden="true">{d.icon}</span> {d.label}
            </button>
        {/each}
    </nav>

    <article class="card">
        <div class="doc-head">
            <h2>{doc.icon} {doc.title}</h2>
            {#if doc.updated}<p class="date">{doc.updated.includes('עדכון') ? doc.updated : `תאריך עדכון אחרון: ${doc.updated}`}</p>{/if}
        </div>

        {#if doc.toc}
            <div class="toc">
                <p class="toc-t">תוכן עניינים</p>
                <ol>{#each doc.toc as t}<li>{t}</li>{/each}</ol>
            </div>
        {/if}

        {#each doc.sections as sec}
            <section>
                <h3>{sec.title}</h3>
                {#each sec.paragraphs ?? [] as p}<p>{p}</p>{/each}
                {#if sec.bullets}<ul>{#each sec.bullets as b}<li>{b}</li>{/each}</ul>{/if}
                {#each sec.subs ?? [] as sub}
                    <h4>{sub.title}</h4>
                    {#each sub.paragraphs ?? [] as p}<p>{p}</p>{/each}
                    {#if sub.bullets}<ul>{#each sub.bullets as b}<li>{b}</li>{/each}</ul>{/if}
                {/each}
                {#if sec.contact}
                    <div class="contact">
                        <a href="mailto:{CONTACT_EMAIL}">✉️ {CONTACT_EMAIL}</a>
                        <a href="tel:{CONTACT_PHONE.replace(/-/g,'')}" dir="ltr">📞 {CONTACT_PHONE}</a>
                    </div>
                {/if}
            </section>
        {/each}
    </article>

    <div class="foot">
        <a class="back" href="/">← חזרה לדף הבית</a>
        <button onclick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>↑ לראש הדף</button>
    </div>
</div>

<style>
    .legal { max-width: 820px; margin: 0 auto; }
    .head { text-align: center; margin-bottom: 22px; }
    .head h1 { font-size: clamp(1.7rem,4vw,2.3rem); font-weight: 800; margin: 0 0 8px; background: linear-gradient(135deg,#60a5fa,#22d3ee); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .head p { color: #94a3b8; margin: 0; }

    .tabs { position: sticky; top: 60px; z-index: 20; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; padding: 10px 0; margin-bottom: 20px; background: rgba(7,11,20,0.85); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(148,163,184,0.15); }
    .tabs button { padding: 8px 15px; border-radius: 999px; border: 1px solid rgba(148,163,184,0.28); background: rgba(148,163,184,0.08); color: #cbd5e1; font-weight: 700; font-size: 0.85rem; cursor: pointer; font-family: inherit; }
    .tabs button.active { background: linear-gradient(135deg,#2563eb,#06b6d4); color: #fff; border-color: transparent; }

    .card { background: rgba(15,23,42,0.6); border: 1px solid rgba(148,163,184,0.16); border-radius: 18px; padding: 28px; }
    @media (max-width: 640px) { .card { padding: 18px; } }
    .doc-head { border-bottom: 1px solid rgba(148,163,184,0.15); padding-bottom: 16px; margin-bottom: 20px; }
    .doc-head h2 { font-size: 1.6rem; font-weight: 800; margin: 0 0 4px; color: #f8fafc; }
    .date { color: #64748b; font-size: 0.9rem; margin: 0; }

    .toc { background: rgba(56,189,248,0.07); border: 1px solid rgba(56,189,248,0.2); border-radius: 12px; padding: 14px 18px; margin-bottom: 22px; }
    .toc-t { font-weight: 800; color: #7dd3fc; margin: 0 0 6px; }
    .toc ol { margin: 0; padding-right: 20px; color: #94a3b8; line-height: 1.8; font-size: 0.95rem; }

    section { margin-bottom: 24px; padding-bottom: 18px; border-bottom: 1px solid rgba(148,163,184,0.08); }
    section:last-child { border-bottom: none; }
    h3 { font-size: 1.15rem; font-weight: 800; color: #e2e8f0; margin: 0 0 10px; padding-right: 10px; border-right: 3px solid #38bdf8; }
    h4 { font-size: 1rem; font-weight: 700; color: #7dd3fc; margin: 16px 0 6px; }
    p { color: #cbd5e1; line-height: 1.9; margin: 0 0 8px; }
    ul { list-style: none; padding: 0; margin: 8px 0; }
    ul li { color: #cbd5e1; line-height: 1.8; padding-right: 18px; position: relative; }
    ul li::before { content: '•'; position: absolute; right: 0; color: #38bdf8; font-weight: 900; }

    .contact { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
    .contact a { display: inline-flex; align-items: center; gap: 6px; background: rgba(148,163,184,0.1); border: 1px solid rgba(148,163,184,0.2); border-radius: 10px; padding: 8px 14px; color: #e2e8f0; text-decoration: none; font-weight: 600; }
    .contact a:hover { background: rgba(56,189,248,0.15); }

    .foot { display: flex; gap: 12px; justify-content: center; margin-top: 28px; flex-wrap: wrap; }
    .foot .back { color: #38bdf8; text-decoration: none; font-weight: 700; padding: 10px 18px; }
    .foot button { background: linear-gradient(135deg,#2563eb,#06b6d4); color: #fff; border: none; border-radius: 10px; padding: 10px 18px; font-weight: 700; cursor: pointer; font-family: inherit; }
</style>
