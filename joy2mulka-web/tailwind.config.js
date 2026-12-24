/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Meiryo は標準と太字しか持たない。500 だと英数字だけ太くなるので 600 にそろえる
      fontWeight: { medium: '600' },
      colors: {
        // 画面全体で使うアクセント色はこの1色だけ
        accent: {
          50: '#eef4f8',
          100: '#d8e6ef',
          200: '#b4cedf',
          300: '#84abc6',
          400: '#4f83a7',
          500: '#2f688f',
          600: '#215579',
          700: '#1a4563',
          800: '#163a53',
          900: '#122f43',
        },
      },
    },
  },
  plugins: [],
}
