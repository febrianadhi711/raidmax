# Dynamax Raid Boss — Owlbear Rodeo Extension

Extension fan-made untuk mengelola raid Pokémon Dynamax di Owlbear Rodeo.

## Isi folder
- `manifest.json` — manifest Owlbear Rodeo.
- `index.html`, `style.css`, `main.js` — tampilan dan logika extension.
- `config.js` — konfigurasi Supabase Poke5e.
- `icon.svg` — ikon extension.

## 1. Konfigurasi Poke5e
Buka `config.js`, lalu isi:

```js
window.POKE5E_CONFIG = {
  SUPABASE_URL: "https://PROJECT-REF.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_SUPABASE_ANON_PUBLIC_KEY",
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
```

Gunakan anon/public key saja. Jangan pernah memasukkan `service_role` key. Karena key ini dapat dibaca dari browser, keamanan akses harus dibatasi oleh kebijakan Supabase/RPC Poke5e.

## 2. Ganti URL manifest
Di `manifest.json`, ganti `YOUR-USERNAME` pada URL ikon dan popover dengan username GitHub Anda. Contoh jika username `febrian`:

`https://febrian.github.io/dynamax-raid-boss/icon.svg`

`https://febrian.github.io/dynamax-raid-boss/index.html`

## 3. Hosting GitHub Pages
1. Buat repository publik bernama `dynamax-raid-boss`.
2. Upload semua file dari folder ini ke root repository.
3. Buka Settings → Pages.
4. Pilih Deploy from a branch → `main` → `/ (root)` → Save.
5. Tunggu deployment selesai.
6. Cek `https://USERNAME.github.io/dynamax-raid-boss/manifest.json`.
7. Tambahkan URL manifest tersebut melalui Owlbear Rodeo → Extensions → Add.

## 4. Cara menggunakan
1. Buka extension di dalam room Owlbear.
2. GM membuka tab Pengaturan, atur Boss, HP, Star Level, shield threshold, pengurangan damage, dan jumlah bar shield.
3. Tekan Terapkan Pengaturan / Mulai Raid.
4. Pemain membuka tab Pokémon dan mengimpor link Poke5e. Jika gagal, gunakan input manual.
5. GM mengatur serangan, damage, shield, wave, dan pergantian turn.
6. Pemain yang mendapat giliran Dynamax dapat menekan tombol Dynamax.

## Catatan implementasi dan batasan
- Data raid disinkronkan melalui Owlbear room metadata (namespace `com.dynamaxraidboss/state`).
- GM saja yang dapat mengubah status raid; pemain dapat mengimpor Pokémon mereka sendiri.
- Shield aktif mengurangi damage sesuai persentase dan mengurangi 1 bar untuk serangan biasa atau 2 bar untuk Max Move. Shield break menurunkan Defense dan Sp. Defense Boss 2 stage.
- Ambang aktivasi shield default 50% HP dan dapat diubah.
- Faint dihitung kumulatif. Raid gagal pada 4 faint atau 10 turn.
- Boss Wave menghapus boost stat dan menonaktifkan efek Ability pemain.
- Dynamax berlangsung 3 turn. HP maksimum sementara dinaikkan 1.5x. Setelah durasi habis, move kembali ke move asli.
- Satu Pokémon dapat Dynamax per raid; kesempatan bergilir berdasarkan urutan roster.
- Boss Attack membagikan serangan ke Pokémon hidup secara bergantian. GM dapat mengatur jumlah serangan.
- Data Poke5e diambil melalui Supabase RPC dan file JSON referensi; halaman Poke5e tidak di-scrape.
- RPC Poke5e dapat berubah atau membatasi akses anon. Jika fungsi RPC tidak tersedia/izin ditolak, extension menampilkan pesan error dan manual entry tetap bisa digunakan.
- Fitur ini merupakan versi awal; uji di room duplikat sebelum digunakan pada sesi utama.

## Referensi
- Owlbear Rodeo Extension docs: https://docs.owlbear.rodeo/extensions/getting-started/
- Owlbear manifest: https://docs.owlbear.rodeo/extensions/reference/manifest/
- Poke5e: https://github.com/Auroratide/poke5e

## Tampilan per peran
DM (role GM) melihat semua kontrol. Pemain hanya melihat Raid Shield. Impor, move, dan Dynamax dijalankan oleh DM.
