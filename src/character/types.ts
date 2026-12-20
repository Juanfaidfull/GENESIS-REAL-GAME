export type Gender = 'male' | 'female';

export type ViewMode = 'both' | 'male' | 'female';

export type CameraPreset = 'front' | 'side' | 'back' | 'face' | 'threequarter';

export type BodyType = 'slim' | 'athletic' | 'robust';

export type BaseFinish = 'underwear' | 'mannequin';

export interface SkinToneOption {
  id: string;
  label: string;
  baseHex: string;
  shadowHex: string;
  blushHex: string;
  lipHex: string;
}

export interface EyeColorOption {
  id: string;
  label: string;
  irisHex: string;
  ringHex: string;
}

export interface MorphParams {
  bodyType: BodyType;
  heightScale: number; // 0.90 .. 1.10
  jawWidth: number; // -1 .. +1
  cheekbones: number; // -1 .. +1
  eyeSize: number; // -1 .. +1
  noseWidth: number; // -1 .. +1
  mouthFullness: number; // -1 .. +1
  testExpression: number; // 0 .. 1 (subtle neutral-to-smile check)
}

export type HairStyleId =
  | 'bald'
  | 'short'
  | 'medium'
  | 'long'
  | 'curly'
  | 'braids'
  | 'ponytail';

export type BeardStyleId = 'none' | 'stubble' | 'full' | 'goatee';

export type MustacheStyleId = 'none' | 'classic' | 'handlebar';

export interface HairStyleOption {
  id: HairStyleId;
  label: string;
  maleDesc: string;
  femaleDesc: string;
}

export interface HairColorOption {
  id: string;
  label: string;
  hex: string;
}

export type ShirtId =
  | 'none'
  | 'tshirt'
  | 'polo'
  | 'dress_shirt'
  | 'scrub_top'
  | 'chef_coat'
  | 'wetsuit_top'
  | 'bikini_halter'
  | 'hawaiian'
  | 'tank_top'
  | 'prisoner_shirt';

export type JacketId =
  | 'none'
  | 'blazer'
  | 'police_jacket'
  | 'firefighter_coat'
  | 'lab_coat'
  | 'lab_coat_bloody'
  | 'pilot_jacket'
  | 'military_jacket'
  | 'denim_jacket'
  | 'hitman_suit'
  | 'priest_cassock';

export type VestId =
  | 'none'
  | 'hivis_vest'
  | 'tactical_vest'
  | 'suit_vest'
  | 'life_vest'
  | 'overall_bib';

export type PantsId =
  | 'none'
  | 'jeans'
  | 'dress_pants'
  | 'cargo'
  | 'firefighter_pants'
  | 'scrub_pants'
  | 'shorts'
  | 'swim_trunks'
  | 'wetsuit_legs'
  | 'prisoner_pants';

export type SkirtId = 'none' | 'pencil' | 'pleated' | 'casual_mini' | 'sarong';

export type ShoesId =
  | 'none'
  | 'sneakers'
  | 'dress_shoes'
  | 'boots'
  | 'heels'
  | 'sandals'
  | 'dive_boots';

export type GlovesId =
  | 'none'
  | 'tactical'
  | 'work_gloves'
  | 'firefighter_gloves'
  | 'dress_gloves';

export type HatId =
  | 'none'
  | 'police_cap'
  | 'pilot_cap'
  | 'stewardess_cap'
  | 'hard_hat'
  | 'fire_helmet'
  | 'chef_hat'
  | 'military_beret'
  | 'baseball_cap'
  | 'sun_hat'
  | 'tactical_helmet';

export type AccessoryId =
  | 'none'
  | 'tie'
  | 'bowtie'
  | 'utility_belt'
  | 'stethoscope'
  | 'sunglasses'
  | 'glasses'
  | 'neck_scarf'
  | 'watch'
  | 'gas_mask';

export type ClothingSlotKey =
  | 'shirt'
  | 'jacket'
  | 'vest'
  | 'pants'
  | 'skirt'
  | 'shoes'
  | 'gloves'
  | 'hat'
  | 'accessories';

export type FabricMaterialId =
  | 'cotton'
  | 'denim'
  | 'wool'
  | 'leather'
  | 'nylon_hivis'
  | 'satin'
  | 'camo'
  | 'beach_print'
  | 'neoprene';

export interface ClothingPieceConfig<T extends string = string> {
  styleId: T;
  colorHex: string;
  materialId: FabricMaterialId;
}

export interface ClothingLoadout {
  shirt: ClothingPieceConfig<ShirtId>;
  jacket: ClothingPieceConfig<JacketId>;
  vest: ClothingPieceConfig<VestId>;
  pants: ClothingPieceConfig<PantsId>;
  skirt: ClothingPieceConfig<SkirtId>;
  shoes: ClothingPieceConfig<ShoesId>;
  gloves: ClothingPieceConfig<GlovesId>;
  hat: ClothingPieceConfig<HatId>;
  accessories: ClothingPieceConfig<AccessoryId>;
}

export type OutfitPresetId =
  | 'casual'
  | 'business'
  | 'police'
  | 'firefighter'
  | 'doctor'
  | 'chef'
  | 'pilot'
  | 'worker'
  | 'military'
  | 'beach'
  | 'surfer'
  | 'sicario'
  | 'preso'
  | 'sacerdote'
  | 'none';

export interface OutfitPresetSpec {
  id: OutfitPresetId;
  label: string;
  category: 'Profesión' | 'Ocio' | 'Base' | 'Campaña';
  male: ClothingLoadout;
  female: ClothingLoadout;
}

export const FABRIC_MATERIALS: ReadonlyArray<{
  id: FabricMaterialId;
  label: string;
  roughnessByte: number;
}> = [
  { id: 'cotton', label: 'Algodón', roughnessByte: 218 },
  { id: 'denim', label: 'Mezclilla', roughnessByte: 208 },
  { id: 'wool', label: 'Lana / Traje', roughnessByte: 196 },
  { id: 'leather', label: 'Cuero', roughnessByte: 112 },
  { id: 'nylon_hivis', label: 'Técnica / Refl.', roughnessByte: 132 },
  { id: 'satin', label: 'Seda / Satén', roughnessByte: 88 },
  { id: 'camo', label: 'Camuflaje', roughnessByte: 214 },
  { id: 'beach_print', label: 'Estampado', roughnessByte: 204 },
  { id: 'neoprene', label: 'Neopreno', roughnessByte: 148 },
];

export const CLOTHING_SWATCHES: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Blanco puro', hex: '#f1f4f8' },
  { label: 'Negro carbón', hex: '#23262e' },
  { label: 'Gris pizarra', hex: '#545b69' },
  { label: 'Azul marino', hex: '#1e3252' },
  { label: 'Azul mezclilla', hex: '#2d5c8a' },
  { label: 'Turquesa médico', hex: '#168794' },
  { label: 'Verde militar', hex: '#2b472b' },
  { label: 'Rojo carmesí', hex: '#b8252a' },
  { label: 'Naranja seguridad', hex: '#e86a17' },
  { label: 'Amarillo bombero', hex: '#e5a91a' },
  { label: 'Caqui / Arena', hex: '#b89f78' },
  { label: 'Café cuero', hex: '#5b3926' },
];

export const CLOTHING_SLOT_LABELS: Record<ClothingSlotKey, string> = {
  shirt: 'Camisa',
  jacket: 'Chaqueta',
  vest: 'Chaleco',
  pants: 'Pantalón',
  skirt: 'Falda',
  shoes: 'Zapatos',
  gloves: 'Guantes',
  hat: 'Casco/Gorra',
  accessories: 'Accesorios',
};

export const SLOT_STYLE_OPTIONS: {
  [K in ClothingSlotKey]: ReadonlyArray<{ id: ClothingLoadout[K]['styleId']; label: string }>;
} = {
  shirt: [
    { id: 'none', label: 'Sin' },
    { id: 'tshirt', label: 'Camiseta' },
    { id: 'polo', label: 'Polo' },
    { id: 'dress_shirt', label: 'Camisa vestir' },
    { id: 'scrub_top', label: 'Filipina méd.' },
    { id: 'chef_coat', label: 'Filipina chef' },
    { id: 'wetsuit_top', label: 'Rashguard' },
    { id: 'bikini_halter', label: 'Top playa' },
    { id: 'hawaiian', label: 'Hawaiana' },
    { id: 'tank_top', label: 'Sin mangas' },
    { id: 'prisoner_shirt', label: 'Camisa preso' },
  ],
  jacket: [
    { id: 'none', label: 'Sin' },
    { id: 'blazer', label: 'Blazer / Saco' },
    { id: 'police_jacket', label: 'Chaq. Policía' },
    { id: 'firefighter_coat', label: 'Traje Bombero' },
    { id: 'lab_coat', label: 'Bata médica' },
    { id: 'lab_coat_bloody', label: 'Bata manchada' },
    { id: 'pilot_jacket', label: 'Saco Piloto' },
    { id: 'military_jacket', label: 'Chaq. Militar' },
    { id: 'denim_jacket', label: 'Chaq. Denim' },
    { id: 'hitman_suit', label: 'Traje Sicario' },
    { id: 'priest_cassock', label: 'Sotana Sacerdote' },
  ],
  vest: [
    { id: 'none', label: 'Sin' },
    { id: 'hivis_vest', label: 'Reflejante' },
    { id: 'tactical_vest', label: 'Táctico' },
    { id: 'suit_vest', label: 'De vestir' },
    { id: 'life_vest', label: 'Salvavidas' },
    { id: 'overall_bib', label: 'Peto overol' },
  ],
  pants: [
    { id: 'none', label: 'Sin' },
    { id: 'jeans', label: 'Jeans' },
    { id: 'dress_pants', label: 'De vestir' },
    { id: 'cargo', label: 'Cargo' },
    { id: 'firefighter_pants', label: 'Bombero' },
    { id: 'scrub_pants', label: 'Médico' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'swim_trunks', label: 'Bañador' },
    { id: 'wetsuit_legs', label: 'Neopreno' },
    { id: 'prisoner_pants', label: 'Pantalón preso' },
  ],
  skirt: [
    { id: 'none', label: 'Sin' },
    { id: 'pencil', label: 'Lápiz' },
    { id: 'pleated', label: 'Plisada' },
    { id: 'casual_mini', label: 'Casual' },
    { id: 'sarong', label: 'Pareo playa' },
  ],
  shoes: [
    { id: 'none', label: 'Descalzo' },
    { id: 'sneakers', label: 'Tenis' },
    { id: 'dress_shoes', label: 'De vestir' },
    { id: 'boots', label: 'Botas' },
    { id: 'heels', label: 'Tacones' },
    { id: 'sandals', label: 'Sandalias' },
    { id: 'dive_boots', label: 'Escarpines' },
  ],
  gloves: [
    { id: 'none', label: 'Sin' },
    { id: 'tactical', label: 'Tácticos' },
    { id: 'work_gloves', label: 'De obra' },
    { id: 'firefighter_gloves', label: 'Bombero' },
    { id: 'dress_gloves', label: 'De vestir' },
  ],
  hat: [
    { id: 'none', label: 'Sin' },
    { id: 'police_cap', label: 'Gorra Policía' },
    { id: 'pilot_cap', label: 'Gorra Piloto' },
    { id: 'stewardess_cap', label: 'Gorro Azafata' },
    { id: 'hard_hat', label: 'Casco Obra' },
    { id: 'fire_helmet', label: 'Casco Bombero' },
    { id: 'chef_hat', label: 'Gorro Chef' },
    { id: 'military_beret', label: 'Boina Militar' },
    { id: 'baseball_cap', label: 'Gorra Casual' },
    { id: 'sun_hat', label: 'Sombrero Sol' },
    { id: 'tactical_helmet', label: 'Casco Táctico' },
  ],
  accessories: [
    { id: 'none', label: 'Sin' },
    { id: 'tie', label: 'Corbata' },
    { id: 'bowtie', label: 'Corbatín' },
    { id: 'utility_belt', label: 'Cinturón táct.' },
    { id: 'stethoscope', label: 'Estetoscopio' },
    { id: 'sunglasses', label: 'Gafas de sol' },
    { id: 'glasses', label: 'Lentes ópticos' },
    { id: 'neck_scarf', label: 'Mascada' },
    { id: 'watch', label: 'Reloj' },
    { id: 'gas_mask', label: 'Máscara de Gas' },
  ],
};

function piece<T extends string>(
  styleId: T,
  colorHex: string,
  materialId: FabricMaterialId,
): ClothingPieceConfig<T> {
  return { styleId, colorHex, materialId };
}

export function createEmptyLoadout(): ClothingLoadout {
  return {
    shirt: piece<ShirtId>('none', '#f1f4f8', 'cotton'),
    jacket: piece<JacketId>('none', '#23262e', 'wool'),
    vest: piece<VestId>('none', '#e86a17', 'nylon_hivis'),
    pants: piece<PantsId>('none', '#2d5c8a', 'denim'),
    skirt: piece<SkirtId>('none', '#23262e', 'wool'),
    shoes: piece<ShoesId>('none', '#23262e', 'leather'),
    gloves: piece<GlovesId>('none', '#23262e', 'leather'),
    hat: piece<HatId>('none', '#1e3252', 'cotton'),
    accessories: piece<AccessoryId>('none', '#23262e', 'leather'),
  };
}

export function cloneLoadout(src: ClothingLoadout): ClothingLoadout {
  return {
    shirt: { ...src.shirt },
    jacket: { ...src.jacket },
    vest: { ...src.vest },
    pants: { ...src.pants },
    skirt: { ...src.skirt },
    shoes: { ...src.shoes },
    gloves: { ...src.gloves },
    hat: { ...src.hat },
    accessories: { ...src.accessories },
  };
}

export const OUTFIT_PRESETS: ReadonlyArray<OutfitPresetSpec> = [
  {
    id: 'police',
    label: 'Policía',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#3f5a73', 'cotton'),
      pants: piece('dress_pants', '#233447', 'cotton'),
      shoes: piece('boots', '#1c1e24', 'leather'),
      hat: piece('police_cap', '#243548', 'nylon_hivis'),
      accessories: piece('utility_belt', '#202229', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#3d4554', 'cotton'),
      pants: piece('dress_pants', '#29303d', 'cotton'),
      shoes: piece('boots', '#1c1e24', 'leather'),
      hat: piece('police_cap', '#29303d', 'nylon_hivis'),
      accessories: piece('utility_belt', '#202229', 'leather'),
    },
  },
  {
    id: 'firefighter',
    label: 'Bombero',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#2b2e36', 'cotton'),
      jacket: piece('firefighter_coat', '#e29518', 'nylon_hivis'),
      pants: piece('firefighter_pants', '#d88c16', 'nylon_hivis'),
      shoes: piece('boots', '#1c1d21', 'leather'),
      gloves: piece('firefighter_gloves', '#24262c', 'leather'),
      hat: piece('fire_helmet', '#25272e', 'nylon_hivis'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#2b2e36', 'cotton'),
      jacket: piece('firefighter_coat', '#c62828', 'nylon_hivis'),
      pants: piece('firefighter_pants', '#b72323', 'nylon_hivis'),
      shoes: piece('boots', '#1c1d21', 'leather'),
      gloves: piece('firefighter_gloves', '#24262c', 'leather'),
      hat: piece('fire_helmet', '#c62828', 'nylon_hivis'),
    },
  },
  {
    id: 'doctor',
    label: 'Médico',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#5690bd', 'cotton'),
      jacket: piece('lab_coat', '#eef2f6', 'cotton'),
      pants: piece('dress_pants', '#22262e', 'wool'),
      shoes: piece('dress_shoes', '#262930', 'leather'),
      accessories: piece('stethoscope', '#262b33', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('scrub_top', '#178896', 'cotton'),
      pants: piece('scrub_pants', '#157d8a', 'cotton'),
      shoes: piece('sneakers', '#f1f4f8', 'nylon_hivis'),
      accessories: piece('stethoscope', '#262b33', 'leather'),
    },
  },
  {
    id: 'chef',
    label: 'Chef',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('chef_coat', '#f3f5f8', 'cotton'),
      pants: piece('dress_pants', '#c22429', 'cotton'),
      shoes: piece('dress_shoes', '#212329', 'leather'),
      hat: piece('chef_hat', '#f5f7fa', 'cotton'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('chef_coat', '#f3f5f8', 'cotton'),
      pants: piece('dress_pants', '#23262e', 'cotton'),
      shoes: piece('dress_shoes', '#212329', 'leather'),
      hat: piece('chef_hat', '#f5f7fa', 'cotton'),
    },
  },
  {
    id: 'pilot',
    label: 'Piloto',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f1f4f8', 'cotton'),
      jacket: piece('pilot_jacket', '#1d3257', 'wool'),
      pants: piece('dress_pants', '#1a2c4d', 'wool'),
      shoes: piece('dress_shoes', '#1d1f24', 'leather'),
      hat: piece('pilot_cap', '#1d3257', 'wool'),
      accessories: piece('tie', '#1f232b', 'satin'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f1f4f8', 'cotton'),
      jacket: piece('blazer', '#c61f26', 'wool'),
      skirt: piece('pencil', '#781820', 'wool'),
      shoes: piece('heels', '#821820', 'leather'),
      hat: piece('stewardess_cap', '#c61f26', 'wool'),
      accessories: piece('neck_scarf', '#c61f26', 'satin'),
    },
  },
  {
    id: 'worker',
    label: 'Obrero',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#284578', 'cotton'),
      vest: piece('hivis_vest', '#eb6e18', 'nylon_hivis'),
      pants: piece('jeans', '#1f3b6e', 'denim'),
      shoes: piece('boots', '#232429', 'leather'),
      gloves: piece('work_gloves', '#d89c28', 'leather'),
      hat: piece('hard_hat', '#f0b21a', 'nylon_hivis'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#ecc224', 'cotton'),
      vest: piece('overall_bib', '#1b73c9', 'denim'),
      pants: piece('jeans', '#1b73c9', 'denim'),
      shoes: piece('boots', '#232429', 'leather'),
      hat: piece('hard_hat', '#f0b21a', 'nylon_hivis'),
    },
  },
  {
    id: 'business',
    label: 'Empresario',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f2f5f8', 'cotton'),
      jacket: piece('blazer', '#1e2129', 'wool'),
      pants: piece('dress_pants', '#1e2129', 'wool'),
      shoes: piece('dress_shoes', '#1d1e22', 'leather'),
      accessories: piece('tie', '#c42228', 'satin'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f2f5f8', 'cotton'),
      jacket: piece('blazer', '#18428c', 'wool'),
      skirt: piece('pencil', '#1b2029', 'wool'),
      shoes: piece('heels', '#1e2026', 'leather'),
      accessories: piece('glasses', '#252830', 'leather'),
    },
  },
  {
    id: 'military',
    label: 'Militar',
    category: 'Profesión',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#323c2a', 'cotton'),
      jacket: piece('military_jacket', '#264526', 'camo'),
      vest: piece('tactical_vest', '#323f2c', 'nylon_hivis'),
      pants: piece('cargo', '#264526', 'camo'),
      shoes: piece('boots', '#222428', 'leather'),
      gloves: piece('tactical', '#282c26', 'leather'),
      hat: piece('military_beret', '#234223', 'wool'),
      accessories: piece('utility_belt', '#272a23', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#323c2a', 'cotton'),
      jacket: piece('military_jacket', '#264526', 'cotton'),
      pants: piece('cargo', '#264526', 'cotton'),
      shoes: piece('boots', '#222428', 'leather'),
      hat: piece('military_beret', '#234223', 'wool'),
      accessories: piece('utility_belt', '#4a3525', 'leather'),
    },
  },
  {
    id: 'beach',
    label: 'Playa',
    category: 'Ocio',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('hawaiian', '#1d8ba8', 'beach_print'),
      pants: piece('swim_trunks', '#e0622d', 'nylon_hivis'),
      shoes: piece('sandals', '#66432b', 'leather'),
      hat: piece('sun_hat', '#d9bf82', 'cotton'),
      accessories: piece('sunglasses', '#1f2229', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('bikini_halter', '#e04f5f', 'beach_print'),
      skirt: piece('sarong', '#1d8ba8', 'beach_print'),
      shoes: piece('sandals', '#785035', 'leather'),
      hat: piece('sun_hat', '#dec58a', 'cotton'),
      accessories: piece('sunglasses', '#2a2024', 'leather'),
    },
  },
  {
    id: 'surfer',
    label: 'Surfista',
    category: 'Ocio',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('wetsuit_top', '#1e2838', 'neoprene'),
      vest: piece('life_vest', '#e86a17', 'nylon_hivis'),
      pants: piece('swim_trunks', '#15829c', 'nylon_hivis'),
      shoes: piece('dive_boots', '#222630', 'neoprene'),
      accessories: piece('watch', '#282c34', 'nylon_hivis'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('wetsuit_top', '#197b94', 'neoprene'),
      pants: piece('wetsuit_legs', '#1c2432', 'neoprene'),
      shoes: piece('dive_boots', '#20242c', 'neoprene'),
      accessories: piece('sunglasses', '#1f2229', 'leather'),
    },
  },
  {
    id: 'casual',
    label: 'Casual',
    category: 'Ocio',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('polo', '#d6dde6', 'cotton'),
      jacket: piece('denim_jacket', '#2c5380', 'denim'),
      pants: piece('jeans', '#274366', 'denim'),
      shoes: piece('sneakers', '#e8ecf2', 'nylon_hivis'),
      accessories: piece('watch', '#4b3324', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('tshirt', '#f0f3f7', 'cotton'),
      skirt: piece('pleated', '#2a3342', 'cotton'),
      shoes: piece('sneakers', '#f0f3f7', 'nylon_hivis'),
      hat: piece('baseball_cap', '#b82c36', 'cotton'),
    },
  },
  {
    id: 'sicario',
    label: 'Sicario',
    category: 'Campaña',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#1c1e24', 'cotton'),
      jacket: piece('hitman_suit', '#181a20', 'wool'),
      pants: piece('dress_pants', '#181a20', 'wool'),
      shoes: piece('dress_shoes', '#15171c', 'leather'),
      gloves: piece('dress_gloves', '#1b1d23', 'leather'),
      accessories: piece('sunglasses', '#14171f', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#1c1e24', 'cotton'),
      jacket: piece('hitman_suit', '#181a20', 'wool'),
      pants: piece('dress_pants', '#181a20', 'wool'),
      shoes: piece('boots', '#15171c', 'leather'),
      gloves: piece('dress_gloves', '#1b1d23', 'leather'),
      accessories: piece('sunglasses', '#14171f', 'leather'),
    },
  },
  {
    id: 'preso',
    label: 'Preso',
    category: 'Campaña',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('prisoner_shirt', '#e06419', 'cotton'),
      pants: piece('prisoner_pants', '#e06419', 'cotton'),
      shoes: piece('sneakers', '#d6dbe0', 'cotton'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('prisoner_shirt', '#e06419', 'cotton'),
      pants: piece('prisoner_pants', '#e06419', 'cotton'),
      shoes: piece('sneakers', '#d6dbe0', 'cotton'),
    },
  },
  {
    id: 'sacerdote',
    label: 'Sacerdote',
    category: 'Campaña',
    male: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f2f4f8', 'cotton'),
      jacket: piece('priest_cassock', '#18191e', 'wool'),
      pants: piece('dress_pants', '#18191e', 'wool'),
      shoes: piece('dress_shoes', '#15171c', 'leather'),
    },
    female: {
      ...createEmptyLoadout(),
      shirt: piece('dress_shirt', '#f2f4f8', 'cotton'),
      jacket: piece('priest_cassock', '#18191e', 'wool'),
      pants: piece('dress_pants', '#18191e', 'wool'),
      shoes: piece('dress_shoes', '#15171c', 'leather'),
    },
  },
  {
    id: 'none',
    label: 'Sin ropa',
    category: 'Base',
    male: createEmptyLoadout(),
    female: createEmptyLoadout(),
  },
];

export interface CharacterConfig {
  gender: Gender;
  skinToneId: string;
  eyeColorId: string;
  baseFinish: BaseFinish;
  morphs: MorphParams;
  hairStyle?: HairStyleId;
  beardStyle?: BeardStyleId;
  mustacheStyle?: MustacheStyleId;
  hairColorHex?: string;
  hairGrayscale?: boolean;
  clothing?: ClothingLoadout;
}

export interface CharacterMetrics {
  vertices: number;
  triangles: number;
  bones: number;
  morphTargets: number;
  materials: number;
  heightMeters: number;
  modularSockets: number;
}

export const HAIR_STYLES: ReadonlyArray<HairStyleOption> = [
  { id: 'short', label: 'Corto', maleDesc: 'Corte clásico lateral', femaleDesc: 'Pixie suave' },
  { id: 'medium', label: 'Medio / Bob', maleDesc: 'Tupé degradado', femaleDesc: 'Melena bob' },
  { id: 'long', label: 'Largo', maleDesc: 'Melena al hombro', femaleDesc: 'Largo fluido' },
  { id: 'curly', label: 'Rizado', maleDesc: 'Rizos con volumen', femaleDesc: 'Melena rizada' },
  { id: 'braids', label: 'Trenzas', maleDesc: 'Trenzas pegadas', femaleDesc: 'Dos trenzas largas' },
  { id: 'ponytail', label: 'Coleta', maleDesc: 'Coleta recogida', femaleDesc: 'Coleta alta' },
  { id: 'bald', label: 'Calvo', maleDesc: 'Despejado', femaleDesc: 'Despejado' },
];

export const BEARD_STYLES: ReadonlyArray<{ id: BeardStyleId; label: string }> = [
  { id: 'none', label: 'Sin barba' },
  { id: 'stubble', label: 'Sombra corta' },
  { id: 'full', label: 'Completa' },
  { id: 'goatee', label: 'Candado' },
];

export const MUSTACHE_STYLES: ReadonlyArray<{ id: MustacheStyleId; label: string }> = [
  { id: 'none', label: 'Sin bigote' },
  { id: 'classic', label: 'Clásico' },
  { id: 'handlebar', label: 'Estilizado' },
];

export const HAIR_COLOR_PRESETS: ReadonlyArray<HairColorOption> = [
  { id: 'jet', label: 'Negro azabache', hex: '#1c1b1e' },
  { id: 'espresso', label: 'Castaño oscuro', hex: '#3b281e' },
  { id: 'chestnut', label: 'Castaño cálido', hex: '#6b4228' },
  { id: 'blonde', label: 'Rubio dorado', hex: '#d4ab62' },
  { id: 'auburn', label: 'Pelirrojo cobrizo', hex: '#9c4327' },
  { id: 'silver', label: 'Gris canoso', hex: '#8f949b' },
  { id: 'platinum', label: 'Rubio platino', hex: '#e2d7be' },
];

export const DEFAULT_MORPHS: MorphParams = {
  bodyType: 'athletic',
  heightScale: 1.0,
  jawWidth: 0,
  cheekbones: 0,
  eyeSize: 0,
  noseWidth: 0,
  mouthFullness: 0,
  testExpression: 0,
};

export const SKIN_TONES: SkinToneOption[] = [
  {
    id: 'fair',
    label: 'Claro cálido',
    baseHex: '#eab492',
    shadowHex: '#c68868',
    blushHex: '#df8c78',
    lipHex: '#c06a64',
  },
  {
    id: 'warm',
    label: 'Medio cálido',
    baseHex: '#d89b74',
    shadowHex: '#af6f4c',
    blushHex: '#cb785e',
    lipHex: '#ad5c52',
  },
  {
    id: 'olive',
    label: 'Oliva dorado',
    baseHex: '#c4885f',
    shadowHex: '#965d3b',
    blushHex: '#b46a4d',
    lipHex: '#995046',
  },
  {
    id: 'tan',
    label: 'Bronceado',
    baseHex: '#ae724b',
    shadowHex: '#824b2c',
    blushHex: '#9b583d',
    lipHex: '#84463d',
  },
  {
    id: 'brown',
    label: 'Moreno',
    baseHex: '#885336',
    shadowHex: '#5e341f',
    blushHex: '#79422c',
    lipHex: '#6c362e',
  },
  {
    id: 'deep',
    label: 'Ébano cálido',
    baseHex: '#5b3624',
    shadowHex: '#391f14',
    blushHex: '#50291d',
    lipHex: '#4b2621',
  },
];

export const EYE_COLORS: EyeColorOption[] = [
  { id: 'hazel', label: 'Avellana', irisHex: '#6e4f32', ringHex: '#352315' },
  { id: 'dark', label: 'Café profundo', irisHex: '#3e271a', ringHex: '#1b100a' },
  { id: 'green', label: 'Verde bosque', irisHex: '#4d6f56', ringHex: '#233829' },
  { id: 'blue', label: 'Azul acero', irisHex: '#4b7292', ringHex: '#21374a' },
  { id: 'amber', label: 'Ámbar', irisHex: '#8f622c', ringHex: '#482d10' },
];

export const MORPH_TARGET_NAMES = [
  'body_slim',
  'body_robust',
  'face_jaw',
  'face_cheekbones',
  'face_eyes',
  'face_nose',
  'face_lips',
  'expr_smile',
  'expr_blink',
  'expr_jaw_open',
  'expr_brow_furrow',
  'expr_brow_raise',
  'expr_mouth_sad',
  'hand_grip_r',
] as const;

export type MorphTargetName = (typeof MORPH_TARGET_NAMES)[number];

export type FacialExpressionId =
  | 'neutral'
  | 'happy'
  | 'angry'
  | 'surprised'
  | 'sad'
  | 'talking'
  | 'pain'
  | 'fear'
  | 'smug'
  | 'crying'
  | 'rage'
  | 'dead';

export const EXPRESSION_PRESETS: ReadonlyArray<{
  id: FacialExpressionId;
  label: string;
  description: string;
}> = [
  { id: 'neutral', label: 'Neutro', description: 'Rostro relajado con parpadeo natural' },
  { id: 'happy', label: 'Feliz', description: 'Sonrisa amable y pómulos elevados' },
  { id: 'angry', label: 'Enojado', description: 'Ceño fruncido y tensión en mandíbula' },
  { id: 'surprised', label: 'Sorpresa', description: 'Cejas elevadas y boca entreabierta' },
  { id: 'sad', label: 'Triste', description: 'Comisuras hacia abajo y mirada seria' },
  { id: 'talking', label: 'Hablando', description: 'Lip-sync procedural para diálogos y cinemáticas' },
  { id: 'pain', label: 'Dolor', description: 'Mueca de herida con ceño tenso y ojos semicerrados' },
  { id: 'fear', label: 'Miedo', description: 'Ojos abiertos, cejas arqueadas y boca tensa' },
  { id: 'smug', label: 'Soberbio', description: 'Media sonrisa confiada y mirada desafiante' },
  { id: 'crying', label: 'Llanto', description: 'Comisuras caídas y parpadeo contenido' },
  { id: 'rage', label: 'Furia', description: 'Ceño agresivo al máximo y mandíbula abierta' },
  { id: 'dead', label: 'Muerto', description: 'Ojos cerrados fijos sin parpadeo y boca inerte' },
];

export type HandPropId =
  | 'none'
  | 'flashlight'
  | 'tactical'
  | 'phone'
  | 'pistol'
  | 'rifle'
  | 'shotgun'
  | 'knife'
  | 'briefcase'
  | 'cigarette'
  | 'binoculars'
  | 'bottle';

export const HAND_PROP_OPTIONS: ReadonlyArray<{
  id: HandPropId;
  label: string;
  twoHanded?: boolean;
  hasMuzzle?: boolean;
}> = [
  { id: 'none', label: 'Sin objeto' },
  { id: 'flashlight', label: 'Linterna' },
  { id: 'tactical', label: 'Táctico', hasMuzzle: true },
  { id: 'phone', label: 'Teléfono' },
  { id: 'pistol', label: 'Pistola', hasMuzzle: true },
  { id: 'rifle', label: 'Rifle', twoHanded: true, hasMuzzle: true },
  { id: 'shotgun', label: 'Escopeta', twoHanded: true, hasMuzzle: true },
  { id: 'knife', label: 'Cuchillo' },
  { id: 'briefcase', label: 'Maletín' },
  { id: 'cigarette', label: 'Cigarrillo' },
  { id: 'binoculars', label: 'Binoculares', twoHanded: true },
  { id: 'bottle', label: 'Botella' },
];

export type BodyState = 'healthy' | 'wounded' | 'dead';

export interface ActorVisualState {
  bloodClothes?: number;
  bloodFace?: number;
  bloodHands?: number;
  bandages?: boolean;
  bruises?: boolean;
}

export const HUMANOID_BONE_NAMES = [
  // Core axial skeleton & facial articulation (15)
  'Hips',
  'Spine',
  'Spine1',
  'Chest',
  'UpperChest',
  'Neck',
  'NeckUpper',
  'Head',
  'Jaw',
  'LeftEye',
  'RightEye',
  'LeftBrow',
  'RightBrow',
  'LeftEyelid',
  'RightEyelid',
  // Pectoral & torso back rig (3)
  'LeftPec',
  'RightPec',
  'BackRigSocket',
  // Left Arm + Twist + Grip (7)
  'LeftShoulder',
  'LeftUpperArm',
  'LeftUpperArmTwist',
  'LeftLowerArm',
  'LeftLowerArmTwist',
  'LeftHand',
  'WeaponGripL',
  // Right Arm + Twist + Grip (7)
  'RightShoulder',
  'RightUpperArm',
  'RightUpperArmTwist',
  'RightLowerArm',
  'RightLowerArmTwist',
  'RightHand',
  'WeaponGripR',
  // Left Hand 5 fingers x 3 phalanges (15)
  'LeftThumb1',
  'LeftThumb2',
  'LeftThumb3',
  'LeftIndex1',
  'LeftIndex2',
  'LeftIndex3',
  'LeftMiddle1',
  'LeftMiddle2',
  'LeftMiddle3',
  'LeftRing1',
  'LeftRing2',
  'LeftRing3',
  'LeftPinky1',
  'LeftPinky2',
  'LeftPinky3',
  // Right Hand 5 fingers x 3 phalanges (15)
  'RightThumb1',
  'RightThumb2',
  'RightThumb3',
  'RightIndex1',
  'RightIndex2',
  'RightIndex3',
  'RightMiddle1',
  'RightMiddle2',
  'RightMiddle3',
  'RightRing1',
  'RightRing2',
  'RightRing3',
  'RightPinky1',
  'RightPinky2',
  'RightPinky3',
  // Left Leg + Twist + Foot Roll (7)
  'LeftUpperLeg',
  'LeftUpperLegTwist',
  'LeftLowerLeg',
  'LeftLowerLegTwist',
  'LeftFoot',
  'LeftHeel',
  'LeftToes',
  // Right Leg + Twist + Foot Roll (7)
  'RightUpperLeg',
  'RightUpperLegTwist',
  'RightLowerLeg',
  'RightLowerLegTwist',
  'RightFoot',
  'RightHeel',
  'RightToes',
] as const;

export type HumanoidBoneName = (typeof HUMANOID_BONE_NAMES)[number];

export const MODULAR_SOCKET_SPECS: ReadonlyArray<{
  name: string;
  bone: HumanoidBoneName;
  offset: [number, number, number];
}> = [
  { name: 'Socket_Head_Hair', bone: 'Head', offset: [0, 0.14, 0] },
  { name: 'Socket_Head_Hat', bone: 'Head', offset: [0, 0.19, 0] },
  { name: 'Socket_Head_FaceAcc', bone: 'Head', offset: [0, 0.09, 0.09] },
  { name: 'Socket_Torso_Shirt', bone: 'Chest', offset: [0, 0.08, 0] },
  { name: 'Socket_Torso_Jacket', bone: 'Chest', offset: [0, 0.08, 0] },
  { name: 'Socket_Torso_Vest', bone: 'UpperChest', offset: [0, 0.02, 0] },
  { name: 'Socket_Pelvis_Pants', bone: 'Hips', offset: [0, -0.02, 0] },
  { name: 'Socket_Hand_L', bone: 'LeftHand', offset: [0.025, -0.052, 0.014] },
  { name: 'Socket_Hand_R', bone: 'RightHand', offset: [-0.025, -0.052, 0.014] },
  { name: 'Socket_Foot_L', bone: 'LeftFoot', offset: [0, -0.04, 0.04] },
  { name: 'Socket_Foot_R', bone: 'RightFoot', offset: [0, -0.04, 0.04] },
];
