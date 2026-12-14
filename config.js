// Isi konfigurasi Supabase Poke5e di sini.
// Gunakan Project URL dan anon/public key dari Supabase.
// JANGAN pernah memasukkan service_role key ke extension yang di-host publik.
window.POKE5E_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  RPC: {
    trainer: "get_trainer",
    pokemon: "get_pokemon",
    moveset: "get_moveset"
  },
  DATA_URLS: {
    moves: "https://raw.githubusercontent.com/Auroratide/poke5e/main/static/data/moves.json",
    pokemon: "https://raw.githubusercontent.com/Auroratide/poke5e/main/static/data/pokemon.json"
  }
};