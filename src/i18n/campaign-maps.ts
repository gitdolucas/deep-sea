import type { MapDocument } from "../game/map-types.js";
import { locale } from "./runtime.js";

/** Copy is keyed by stable map ID, so changing language never affects progression. */
const normal: readonly [string, string][] = [
  ["Curva da Lanterna", "Posicione duas Arc Spines ao redor da primeira curva para conter Stoneclaws. Acrescente uma Metralhadora de Bolhas antes da chegada dos Razoreels na última onda."],
  ["Águas Rasas Divididas", "Cubra os dois canais enquanto os ataques chegam em momentos diferentes. Reforce a junção contra Stoneclaws blindados e defenda ambas as rotas quando atacarem juntas."],
  ["Desvio das Algas", "Defenda as curvas das algas com Arc Spine. Acrescente uma defesa no caminho mais curto antes dos primeiros Razoreels na onda 2."],
  ["Portão Quebra-Conchas", "Construa perto das duas curvas internas. Stoneclaws blindados lideram a onda 2, dando tempo para suas defesas quebrarem os escudos antes do enxame."],
  ["Acesso ao Bastião", "Use a plataforma elevada para vigiar a curva norte. Cubra primeiro a curva oeste e reforce o acesso leste antes da onda 2."],
  ["Zigue-zague do Recife", "Cubra os trechos retos com o Laser Tideheart. Confira a próxima fossa antes de gastar conchas em melhorias."],
  ["Bacia do Eco", "Use a Zona de Vibração para conter grupos na bacia norte enquanto defesas próximas disparam. Reforce a fossa leste antes da onda 2."],
  ["Corrente Cruzada", "Reforce o centro contra inimigos de várias fossas. Mantenha uma defesa antecipada no acesso leste contra grupos de Needlefins."],
  ["Bastião da Pérola", "Dê ao Laser Tideheart uma visão clara do acesso oeste. Um Colosso blindado avança por lá na última onda enquanto inimigos rápidos atacam do sudeste."],
  ["Terraço Submerso", "Observe a rota norte subir dois terraços e descer até a Cidadela. O Nautilus de Pressão pode conter grupos numa curva enquanto outras torres disparam."],
  ["Plataforma da Meia-Noite", "Cubra a plataforma norte aberta com fogo contínuo. Guarde conchas para grupos blindados que chegam pelo canal oeste inferior."],
  ["Falha das Águas de Vidro", "Divida suas defesas iniciais entre o acesso oeste e o canal leste inferior. Confira a prévia da onda antes de as fossas norte e sul abrirem."],
  ["Corrida do Guardião", "Cause dano contínuo na fossa norte contra o Colosso. As fossas oeste e sul precisam de cobertura própria quando grupos blindados começarem a se sobrepor."],
  ["Coroa Submersa", "Quatro rampas levam à Cidadela submersa. Use as longas curvas externas para manter Colossos ao alcance antes da junção das rotas."],
  ["Limiar da Fossa", "Cubra os quatro acessos desde cedo. A passagem norte e a fossa sul ficam em alturas opostas. Reforce leste e sul contra os Colossos finais."],
];
const hard: readonly [string, string][] = [
  ["Plataforma das Ondas", "Cubra a plataforma oeste e o acesso leste submerso de posições separadas. O Colosso final vem do norte enquanto Razoreels atacam do leste."],
  ["Canais Dourados", "Use a margem elevada ao lado do canal norte para fogo contínuo. Cubra a curva sudeste submersa enquanto Guardiões atraem fogo na junção."],
  ["Portões das Agulhas", "O portão sul fica acima da corrente leste inferior. Cubra as duas alturas cedo para impedir a passagem dos Needlefins."],
  ["Bastião de Sal", "Divida o fogo entre o bastião sul e o canal leste inferior. Stoneclaws pesados se agrupam na curva sul enquanto enguias protegidas chegam do norte."],
  ["Portão da Maré", "Construa nos dois lados do portão elevado antes de os ataques se sobreporem. A onda final envia um Bulwark pelo sul e um Strider pelo canal norte."],
  ["Túmulo da Lanterna", "As plataformas internas dividem a visão entre a curva norte e a corrente leste inferior. Observe a quarta fossa e cubra-a separadamente."],
  ["Recife do Arpão", "A crista interna divide as rotas norte e oeste; posicione torres de lentidão nos acessos necessários. Guarde conchas para a investida protegida do sul."],
  ["Corrente Quádrupla", "A rota norte sobe dois degraus enquanto oeste e leste passam abaixo das margens. Cubra a saída leste antes de o Bulwark chegar à curva final."],
  ["Cofre das Águas Rochosas", "A crista interna separa o cofre oeste da reta norte. Cubra os dois lados antes de os enxames protegidos desviarem o fogo do Rift Strider."],
  ["Reservatório Sombrio", "Cubra o norte elevado, a curva oeste inferior e o reservatório sul. O Nautilus de Pressão pode conter escoltas nas curvas enquanto lasers acompanham Colossos."],
  ["Ponte de Vidro Noturno", "As cristas internas separam a ponte oeste da curva leste. Reforce o corredor norte contra os Rift Striders e observe a fossa sul."],
  ["Astrolábio Quebrado", "Cubra as bifurcações elevadas norte e sul de posições separadas. O primeiro Bulwark segue pelo oeste e um Murk Leviathan chega do sul na investida final."],
  ["Coroa de Algas Negras", "Cinco fossas alimentam três frentes. Cubra o canal leste inferior para os dois cardumes e reforce o oeste antes da chegada dos Colossos."],
  ["Espiral do Guardião", "A espiral norte sobe acima do acesso oeste inferior. Cubra as duas fossas sul antes de se unirem e mantenha fogo dos dois lados da bacia oeste."],
  ["Eclusa Abissal", "Use linhas de fogo separadas para a eclusa elevada, a fossa oeste e a curva leste. Na onda final, um Leviathan vem pelo oeste, um Bulwark pelo leste e um Strider pela eclusa."],
];
const nightmare = ["Baixios Quebra-mar", "Zigue-zague de Coral", "Junção das Fossas Gêmeas", "Meridiano do Cerco", "Profundezas Nulas", "Confluência Radial", "Circuito Simétrico", "Quatro Embocaduras", "Revezamento Navalha", "Aperto de Torno", "Delta Sombrio", "Dupla Hélice", "Pavio Curto", "Espinha do Cerco", "Meridiano Trançado", "Grande Cerco", "Última Maré"];

const mapIds: Record<"normal" | "hard" | "nightmare", readonly string[]> = {
  "normal": [
    "normal_01_lantern_bend",
    "normal_02_split_shoals",
    "normal_03_kelp_bypass",
    "normal_04_shellbreak_gate",
    "normal_05_bastion_approach",
    "normal_06_reef_switchback",
    "normal_07_echo_basin",
    "normal_08_crosscurrent",
    "normal_09_pearl_bastion",
    "normal_10_drowned_terrace",
    "normal_11_midnight_shelf",
    "normal_12_glasswater_fault",
    "normal_13_wardens_run",
    "normal_14_sunken_crown",
    "normal_15_trench_threshold"
  ],
  "hard": [
    "hard_01_breaker_shelf",
    "hard_02_gilded_channels",
    "hard_03_needlefin_gates",
    "hard_04_salt_bastion",
    "hard_05_tidegate",
    "hard_06_lantern_grave",
    "hard_07_harpoon_reef",
    "hard_08_fourfold_current",
    "hard_09_cragwater_vault",
    "hard_10_murk_reservoir",
    "hard_11_nightglass_span",
    "hard_12_broken_astrolabe",
    "hard_13_black_kelp_crown",
    "hard_14_warden_spiral",
    "hard_15_abyssal_lock"
  ],
  "nightmare": [
    "map_01_tutorial",
    "map_02_reef_run",
    "map_03_twin_reef",
    "map_04_siege_meridian",
    "map_05_null_depths",
    "map_06_radial_hub",
    "map_07_symmetric_circuit",
    "map_08_quad_mouth",
    "map_09_razor_relay",
    "map_10_vice_grip",
    "map_11_murk_delta",
    "map_12_double_helix",
    "map_13_short_fuse",
    "map_14_siege_spine",
    "map_15_braided_meridian",
    "map_16_grand_siege",
    "map_17_last_tide"
  ]
};

export function localizeCampaignMap(document: MapDocument, difficulty: "normal" | "hard" | "nightmare"): MapDocument {
  if (locale !== "pt-BR") return document;
  const index = mapIds[difficulty].indexOf(document.id);
  if (difficulty === "nightmare") return nightmare[index] ? { ...document, name: nightmare[index] } : document;
  const copy = (difficulty === "normal" ? normal : hard)[index];
  return copy ? { ...document, name: copy[0], description: copy[1] } : document;
}
