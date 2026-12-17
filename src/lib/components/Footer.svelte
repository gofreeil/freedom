<script lang="ts">
    import { t, locale } from "svelte-i18n";
    import { get } from "svelte/store";
    import { OTHER_NETWORK_SITES } from "$lib/seo";
    import { pwa } from "$lib/pwa.svelte";
    let _loc = $state(get(locale));
    $effect(() => locale.subscribe(l => (_loc = l)));
    const tFn = (k: string) => { void _loc; return get(t)(k); };
</script>

<footer class="bg-[#0d1117]/50 border-t border-white/10 pt-2 md:pt-3 pb-0 md:pb-1 mt-1 md:mt-0">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <!-- רשת "יוצאים לחירות": קישורי טקסט אמיתיים לכל אתרי הרשת.
             באתר האם זה גם הצומת שממנו גוגל ומנועי ה-AI לומדים אילו אתרים
             שייכים למותג (יחד עם subOrganization ב-JSON-LD), וגם שער מעשי
             שמנווט את המבקרים אל הפלטפורמה שהם צריכים. -->
        <!-- מוסתרת בנייד (hidden md:block): הקישורים נשארים ב-HTML כך שגוגל ומנועי ה-AI ממשיכים לראות אותם, והרצועה עצמה מוצגת רק בדסקטופ. -->
        <nav aria-labelledby="network-links-title" class="hidden md:block border-b border-white/10 pb-2 mb-2">
            <h2 id="network-links-title" class="mb-1.5 text-xs font-black tracking-wide text-yellow-500/90 text-center md:text-right">
                אתרי הרשת
            </h2>
            <ul class="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 text-[11px] md:text-xs font-semibold text-gray-400">
                {#each OTHER_NETWORK_SITES as site (site.url)}
                    <li>
                        <!-- לשונית חדשה, כמו כל קישור-חוץ באתר — הביקור כאן לא נקטע -->
                        <a
                            href={site.url}
                            title={site.description}
                            target="_blank"
                            rel="noopener noreferrer"
                            class="hover:text-white transition-colors"
                        >{site.name}</a>
                    </li>
                {/each}
            </ul>
        </nav>

        <!-- Desktop: title centered above -->
        <a
            href="https://gofreeil.com/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={tFn("footer.brand_aria")}
            class="hidden md:flex justify-center pt-1 pb-1 hover:opacity-80 transition-opacity"
        >
            <p class="text-lg md:text-xl font-black text-yellow-500">
                {tFn("footer.brand")}
            </p>
        </a>

        <div
            class="flex flex-col items-center justify-center gap-0 md:gap-1"
        >
            <!-- Mobile only: Brand text -->
            <a
                href="https://gofreeil.com/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tFn("footer.brand_aria")}
                style="cursor: pointer;"
                class="flex md:hidden items-center gap-3 hover:opacity-80 transition-opacity"
            >
                <div class="flex flex-col text-right leading-tight">
                    <p class="text-yellow-400 font-black text-base">
                        {tFn("footer.brand")}
                    </p>
                </div>
            </a>

            <!-- Center: Links -->
            <nav
                aria-label={tFn("footer.bottom_nav_aria")}
                class="flex items-center gap-x-1.5 gap-y-1 md:gap-3 text-xs md:text-base text-gray-300 font-bold flex-wrap md:flex-nowrap justify-center whitespace-nowrap"
            >
                <a href="/about/legal" class="hover:text-white transition-colors text-center leading-tight">{tFn("footer.terms_part1")}<br class="md:hidden" /><span class="hidden md:inline">,&nbsp;</span>{tFn("footer.terms_part2")}</a>
                <span class="text-gray-600 font-black" aria-hidden="true">|</span>
                <a href="mailto:freedomhasbegun@gmail.com" class="hover:text-white transition-colors whitespace-nowrap" aria-label={tFn("footer.contact_email_aria")}>{tFn("contact_us")}</a>
                <span class="text-gray-600 font-black" aria-hidden="true">|</span>
                <a href="https://docs.google.com/forms/d/e/1FAIpQLSd54dS1D-MkSVY5PQST2pBm8cOMA5npTcA-xAgDSLQxD3OpUw/viewform?usp=header" target="_blank" rel="noopener noreferrer" class="hover:text-white transition-colors text-center leading-tight">{tFn("footer.leaders_part1")}<br class="md:hidden" /><span class="hidden md:inline">&nbsp;</span>{tFn("footer.leaders_part2")}</a>
                {#if !pwa.isStandalone}
                    <span class="hidden md:inline text-gray-600 font-black" aria-hidden="true">|</span>
                    <button
                        type="button"
                        onclick={() => void pwa.triggerInstall()}
                        class="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-xs md:text-sm font-bold text-emerald-200 hover:bg-emerald-500/25 hover:text-white transition-colors"
                    >
                        <span aria-hidden="true">📲</span>
                        <span>הורד כאפליקציה</span>
                    </button>
                {/if}
            </nav>

            <!-- Left: Copyright -->
            <p class="text-gray-400 font-bold text-xs md:text-sm text-center pt-1 md:pt-1 pb-2 md:pb-1">
                &copy; {new Date().getFullYear()} {tFn("all_rights_reserved")}
            </p>
        </div>
    </div>
</footer>
