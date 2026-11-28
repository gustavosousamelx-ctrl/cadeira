/* Nichos: o mesmo sistema para barbearia, salão, unhas, estética, tatuagem e banho e tosa.
   Só muda o vocabulário e os serviços sugeridos no cadastro; agenda, caixa e regras são as mesmas. */
export const NICHES = ['barbearia', 'salao', 'unhas', 'estetica', 'tatuagem', 'pet'] as const;
export type Niche = typeof NICHES[number];

type Starter = [name: string, description: string, durationMin: number, priceCents: number];
export interface NicheInfo {
  id: Niche;
  label: string;          // nome do nicho (cadastro, configurações)
  pro: string; pros: string;  // como se chama quem atende
  shop: string; fem: boolean; // como se chama o lugar (e o gênero, para "a barbearia" / "o salão")
  services: Starter[];    // serviços sugeridos no cadastro
  example: [string, number]; // exemplo de comissão: "um corte de R$ 45,00"
  ph: { service: string; title: string; desc: string; note: string; instagram: string; product: string }; // exemplos nos campos
  schema: string;         // tipo schema.org da página pública
}

export const NICHE: Record<Niche, NicheInfo> = {
  barbearia: {
    id: 'barbearia', label: 'Barbearia', pro: 'barbeiro', pros: 'barbeiros', shop: 'barbearia', fem: true,
    services: [['Corte', 'Máquina ou tesoura, com finalização', 30, 4500], ['Barba', 'Toalha quente e navalha', 30, 3500], ['Corte e barba', 'Os dois no mesmo horário', 60, 7500]],
    example: ['um corte', 4500],
    ph: { service: 'Pigmentação', title: 'degradê, barba', desc: 'Corte clássico e barba com toalha quente desde 2015.', note: 'prefere máquina 2 nas laterais', instagram: '@suabarbearia', product: 'pomada modeladora' },
    schema: 'HairSalon',
  },
  salao: {
    id: 'salao', label: 'Salão de beleza', pro: 'profissional', pros: 'profissionais', shop: 'salão', fem: false,
    services: [['Corte feminino', 'Lavagem, corte e finalização', 60, 9000], ['Escova', 'Lavagem e escova modelada', 45, 6000], ['Coloração', 'Tintura da raiz às pontas', 120, 18000], ['Hidratação', 'Tratamento com máscara e finalização', 45, 8000]],
    example: ['uma escova', 6000],
    ph: { service: 'Progressiva', title: 'cor, cortes', desc: 'Cabelo, cor e tratamento com hora marcada.', note: 'usa tom 7.1 na coloração', instagram: '@seusalao', product: 'máscara de hidratação' },
    schema: 'HairSalon',
  },
  unhas: {
    id: 'unhas', label: 'Manicure, nail designer e sobrancelha', pro: 'profissional', pros: 'profissionais', shop: 'estúdio', fem: false,
    services: [['Manicure', 'Cutilagem e esmaltação', 45, 3500], ['Pedicure', 'Cutilagem e esmaltação dos pés', 50, 4000], ['Pé e mão', 'Manicure e pedicure no mesmo horário', 90, 7000], ['Alongamento em gel', 'Aplicação com esmaltação', 150, 18000], ['Design de sobrancelha', 'Medição, pinça e acabamento', 30, 4500]],
    example: ['uma manicure', 3500],
    ph: { service: 'Manutenção de gel', title: 'gel, nail art', desc: 'Unhas e sobrancelhas com hora marcada.', note: 'prefere formato amendoado', instagram: '@seuestudio', product: 'óleo de cutícula' },
    schema: 'NailSalon',
  },
  estetica: {
    id: 'estetica', label: 'Clínica de estética', pro: 'esteticista', pros: 'esteticistas', shop: 'clínica', fem: true,
    services: [['Limpeza de pele', 'Higienização, extração e máscara', 60, 15000], ['Drenagem linfática', 'Massagem manual corporal', 60, 13000], ['Massagem relaxante', 'Corpo inteiro, com óleo', 60, 14000], ['Depilação de pernas', 'Cera, pernas inteiras', 40, 7000]],
    example: ['uma limpeza de pele', 15000],
    ph: { service: 'Peeling', title: 'facial, corporal', desc: 'Cuidados com a pele e o corpo, com hora marcada.', note: 'pele sensível, evitar ácidos', instagram: '@suaclinica', product: 'protetor solar' },
    schema: 'BeautySalon',
  },
  tatuagem: {
    id: 'tatuagem', label: 'Estúdio de tatuagem', pro: 'tatuador', pros: 'tatuadores', shop: 'estúdio', fem: false,
    services: [['Tatuagem pequena', 'Até 10 cm, traço fino', 60, 25000], ['Sessão de meio período', 'Até 3 horas de sessão', 180, 60000], ['Retoque', 'Retoque de tatuagem feita no estúdio', 60, 10000]],
    example: ['uma tatuagem pequena', 25000],
    ph: { service: 'Sessão de dia inteiro', title: 'fineline, realismo', desc: 'Tatuagem autoral com hora marcada.', note: 'quer a arte no antebraço esquerdo', instagram: '@seuestudio', product: 'pomada cicatrizante' },
    schema: 'TattooParlor',
  },
  pet: {
    id: 'pet', label: 'Banho e tosa', pro: 'tosador', pros: 'tosadores', shop: 'pet shop', fem: false,
    services: [['Banho', 'Porte pequeno, com secagem', 60, 6000], ['Banho e tosa higiênica', 'Porte pequeno', 90, 8000], ['Banho e tosa completa', 'Porte pequeno, tosa na máquina ou tesoura', 120, 11000], ['Hidratação de pelos', 'Junto com o banho', 30, 4000]],
    example: ['um banho', 6000],
    ph: { service: 'Banho porte grande', title: 'tosa na tesoura', desc: 'Banho e tosa com hora marcada.', note: 'Thor, shih-tzu, tem medo de secador', instagram: '@seupetshop', product: 'shampoo para pelos claros' },
    schema: 'LocalBusiness',
  },
};

export const isNiche = (v: unknown): v is Niche => typeof v === 'string' && (NICHES as readonly string[]).includes(v);
/** Nicho de um estabelecimento (sem nicho conhecido = barbearia, o comportamento de sempre). */
export const nicheOf = (v: unknown): NicheInfo => NICHE[isNiche(v) ? v : 'barbearia'];

/** Palavras prontas para os textos: "a barbearia", "do salão", "na clínica", "sua barbearia", "Barbeiro". */
export function words(v: unknown) {
  const n = nicheOf(v), a = n.fem ? 'a' : 'o', cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return {
    ...n, Pro: cap(n.pro), Pros: cap(n.pros), Shop: cap(n.shop),
    a: `${a} ${n.shop}`, da: `${n.fem ? 'da' : 'do'} ${n.shop}`, na: `${n.fem ? 'na' : 'no'} ${n.shop}`,
    sua: `${n.fem ? 'sua' : 'seu'} ${n.shop}`, minha: `${n.fem ? 'minha' : 'meu'} ${n.shop}`,
    criada: n.fem ? 'criada' : 'criado', inteira: n.fem ? 'inteira' : 'inteiro',
  };
}
export type Words = ReturnType<typeof words>;
