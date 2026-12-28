/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: { fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "sans-serif"] }, colors: { navy: { 700: "#1d4276", 800: "#14325c", 900: "#0d2240" } } } },
  plugins: [],
};
