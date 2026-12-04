
<script setup lang="ts">
definePageMeta({
  layout: false,
  auth: false,
})

const banDetails = {
  title: 'Account suspended',
  description:
    'Your Kivo account has been suspended because some activity was found to violate our Community Guidelines.',
  reason: 'Violation of Community Guidelines',
  date: 'December 4, 2026',
  appealAvailable: true,
}

const appeal = () => {
  navigateTo('/appeal')
}
</script>

<template>
  <main class="min-h-screen bg-[#062C30] text-[#D9FAF6] flex flex-col px-5 sm:px-8">

    <!-- Header -->
    <header class="w-full max-w-6xl mx-auto py-7">
      <NuxtLink to="/" class="inline-flex items-center gap-3">
        <!-- Kivo logo placeholder -->
        <AppLogo class="h-7 w-7 text-brand-200" />
        <span class="text-2xl font-extrabold tracking-tight">
          Kivo
        </span>
      </NuxtLink>
    </header>

    <!-- Main content -->
    <section class="w-full max-w-md mx-auto my-auto py-12 text-center">

      <!-- Restriction icon -->
      <div
        class="w-24 h-24 mx-auto mb-8 rounded-[28px]
        flex items-center justify-center
        bg-[#0B6B6E]/30 border border-[#0FA3A8]/40
        shadow-[0_0_55px_rgba(15,163,168,0.12)]"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          class="w-12 h-12 text-[#2ED4C7]"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"
          />
          <path
            stroke-linecap="round"
            d="M12 8v4m0 4h.01"
          />
        </svg>
      </div>

      <!-- Heading -->
      <p class="text-xs font-bold tracking-[0.2em] text-[#2ED4C7]">
        ACCOUNT RESTRICTION
      </p>

      <h1 class="text-3xl sm:text-4xl font-extrabold tracking-tight mt-4">
        {{ banDetails.title }}
      </h1>

      <p class="text-sm sm:text-base text-[#82ECE4] leading-7 mt-4">
        {{ banDetails.description }}
      </p>

      <!-- Ban information -->
      <div
        class="mt-9 rounded-2xl border border-[#0FA3A8]/20
        bg-[#0B6B6E]/20 px-5 divide-y divide-[#0FA3A8]/20"
      >
        <div class="flex justify-between items-center gap-4 py-5 text-left">
          <span class="text-xs text-[#82ECE4]">Reason</span>
          <span class="text-xs sm:text-sm font-semibold text-right">
            {{ banDetails.reason }}
          </span>
        </div>

        <div class="flex justify-between items-center gap-4 py-5 text-left">
          <span class="text-xs text-[#82ECE4]">Date issued</span>
          <span class="text-xs sm:text-sm font-semibold">
            {{ banDetails.date }}
          </span>
        </div>
      </div>

      <!-- Information notice -->
      <div
        class="mt-5 p-4 rounded-xl bg-[#0B6B6E]/30
        flex gap-3 text-left"
      >
        <div
          class="w-5 h-5 shrink-0 rounded-full border
          border-[#2ED4C7] text-[#2ED4C7]
          flex items-center justify-center text-xs font-bold"
        >
          i
        </div>

        <p class="text-xs text-[#82ECE4] leading-6">
          You currently cannot access your Kivo account.
          If you believe this decision was made in error,
          you can submit an appeal for review.
        </p>
      </div>

      <!-- Appeal button -->
      <button
        v-if="banDetails.appealAvailable"
        @click="appeal"
        class="w-full mt-7 py-4 px-6 rounded-full
        bg-[#D9FAF6] text-[#062C30]
        font-bold text-sm
        hover:bg-[#82ECE4] hover:-translate-y-0.5
        active:translate-y-0
        transition-all duration-200
        flex items-center justify-center gap-3"
      >
        Appeal this decision

        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          class="w-5 h-5"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M5 12h14m-7-7 7 7-7 7"
          />
        </svg>
      </button>

      <!-- Support -->
      <p class="mt-8 text-sm text-[#82ECE4]">
        Need help?

        <a
          href="mailto:support@kivo.app"
          class="font-bold text-[#2ED4C7] hover:underline"
        >
          Contact Kivo Support
        </a>
      </p>

    </section>

    <!-- Footer -->
    <footer class="w-full py-7 text-center">
      <p class="text-xs text-[#82ECE4]/50">
        © {{ new Date().getFullYear() }} Kivo. All rights reserved.
      </p>
    </footer>

  </main>
</template>
