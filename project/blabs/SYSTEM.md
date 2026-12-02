# HORIZON WEB V3 - FULL SYSTEM REVERSE

Ini bukan lagi demo voxel doang. Ini full system kayak game aslinya, di-reverse ke WebJS.

## Yang di-reverse dari Horizon / Minecraft Java 26.3

### 1. ENVIRONMENT
- `js/environment/world.js` - World 64x64, caves, ores, trees, biome (snow, beach)
- `js/environment/sky.js` - Sky + fog + clouds bergerak
- `js/environment/lighting.js` - Sun + Hemisphere
- `js/environment/icons.js` - Icon tiap blok digambar prosedural via Canvas (16x16 pixel art), dipakai di hotbar & inventory
- `js/environment/particles.js` - Partikel hancur blok, partikel jatuh, dll
- `js/mechanics/daynight.js` - Siklus siang/malam, warna langit berubah, matahari jalan

### 2. AUDIO / SFX
- `js/audio/sfx.js` - Semua SFX digenerate via Web Audio API, tanpa file mp3:
  - break (noise burst), place (click), step, pickup (pop), hurt, eat, explosion, levelup, command
  - Musik ambient? - drone halus pakai oscillator, bisa di-mute (M)

### 3. BLOCKS - Lengkap + Kegunaan
- `js/blocks/blocks.js` - 22 blok:
  GRASS, DIRT, STONE, COBBLE, WOOD, LEAVES, SAND, PLANKS, GLASS, BRICK, SNOW, COAL ORE, IRON ORE, GOLD ORE, DIAMOND ORE, BEDROCK, BEDROCK, CRAFTING TABLE, FURNACE, TORCH, WATER (visual), TNT
  Tiap blok punya: hardness (berapa lama dihancurin), drop (jatuh jadi item apa), tool yang cocok, blast resistance, transparan / solid, warna top/side/bottom, icon
- Hardness: Bedrock = unbreakable, Stone = 3 detik survival / instant creative, Dirt = cepat, dll
- Drop: Stone -> Cobble, Coal Ore -> Coal item, Diamond Ore -> Diamond, dll

### 4. ITEMS
- `js/blocks/items.js` - Items: Coal, Iron Ingot, Gold Ingot, Diamond, Stick, Torch, TNT, Pickaxe, dll
- Inventory punya COUNT (bukan infinite di Survival). Break -> drop -> pickup -> masuk inventory.
- Hotbar 9 slot + Inventory 27 slot (tekan E)

### 5. COMMANDS (Chat)
- Tekan T atau / untuk buka chat, ketik command:
  /help, /give <block> [jumlah], /tp <x> <y> <z>, /gamemode <creative|survival>, /time set <day|night|noon|midnight>, /weather <clear|rain>, /clear, /fill <block>, /heal, /fly, /speed <1-3>, /seed, /kill, /spawn, /setblock <x> <y> <z> <block>
- Semua command jalan di browser, tanpa server.

### 6. MEKANIK
- `js/player/physics.js` - AABB, gravitasi, lompat, sprint, fly
- `js/player/health.js` - Health 20, fall damage, regen, death + respawn, hunger (turun kalau lari/lompat terus)
- `js/mechanics/drops.js` - Drop entity: blok hancur jadi item kecil melayang, bisa diambil kalau dekat
- `js/mechanics/mobs.js` - 3 mob kubus (Pig) yang jalan random, bisa dipukul, drop pork, respawn
- `js/blocks/crafting.js` - Crafting 2x2: Wood -> Planks (4), Planks + Planks -> Stick, Stone + Stick -> Pickaxe, dll. Buka dengan E.
- `js/mechanics/daynight.js` - Waktu jalan, malam lebih gelap, torch bisa menerangi (visual)

### 7. KONTROL - Browser Only, Keyboard/Mouse
- W A S D gerak, Mouse lihat, Klik Kiri hancurin (tahan), Klik Kanan pasang, Space lompat, Shift lari, F fly, E inventory/crafting, T / chat command, 1-9 hotbar, R respawn, M mute, Q drop item

## Cara Main
1. Buka index.html
2. Launcher -> PLAY OFFLINE
3. Game -> KLIK UNTUK MAIN
4. Coba: Tekan T, ketik /give diamond 64, Enter. Tekan E untuk crafting.

Semua aset (icon, sfx) digenerate di browser, bukan nyomot file asli.
