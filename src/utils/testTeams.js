import { SHIRT_SIZES, getEntryFee, getTeamPaymentStatus } from '../types/tournament.js';

const MALE = ['André', 'Bruno', 'Caio', 'Diego', 'Edson', 'Felipe', 'Gustavo', 'Heitor', 'Igor', 'João', 'Kauã', 'Lucas', 'Marcos', 'Nelson', 'Otávio', 'Pedro', 'Rafael', 'Sérgio', 'Thiago', 'Vitor'];
const FEMALE = ['Aline', 'Beatriz', 'Camila', 'Daniela', 'Elisa', 'Fernanda', 'Gabriela', 'Helena', 'Isabela', 'Júlia', 'Karina', 'Larissa', 'Mariana', 'Natália', 'Olívia', 'Patrícia', 'Renata', 'Sabrina', 'Tatiana', 'Vanessa'];
const SURNAMES = ['Almeida', 'Barbosa', 'Cardoso', 'Dias', 'Esteves', 'Ferreira', 'Gomes', 'Henriques', 'Iglesias', 'Jardim', 'Lima', 'Moraes', 'Nogueira', 'Oliveira', 'Pereira', 'Queiroz', 'Ribeiro', 'Santana', 'Teixeira', 'Vieira'];
const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Duplas fictícias, marcadas com isTest, para experimentar sorteio, chave e programação.
 * Os nomes não se repetem no torneio: um nome igual contaria como o mesmo atleta em duas categorias.
 */
export function createTestTeams(category, count, teams) {
  const used = new Set(teams.flatMap(t => [plain(t.player1?.name), plain(t.player2?.name)]));
  const available = firstNames => shuffled(firstNames.flatMap(f => SURNAMES.map(s => `${f} ${s}`))).filter(n => !used.has(plain(n)));
  const kind = plain(category.name);
  const male = available(MALE);
  const female = available(FEMALE);
  const [first, second] = /femin/.test(kind) ? [female, female] : /mist/.test(kind) ? [male, female] : [male, male];

  const fee = getEntryFee(category);
  const status = fee > 0 ? 'PENDING' : 'EXEMPT';
  const player = name => ({
    name,
    nickname: '',
    phone: '',
    shirtSize: SHIRT_SIZES[Math.floor(Math.random() * SHIRT_SIZES.length)],
    payment: { status, method: 'PIX', amount: 0, fee, isSecondCategory: false },
  });

  const created = [];
  while (created.length < count && first.length > 0 && second.length > (first === second ? 1 : 0)) {
    const a = first.pop();
    const b = second.pop();
    created.push({
      id: `team-${crypto.randomUUID()}`,
      categoryId: category.id,
      displayName: `${a.split(' ')[0]} & ${b.split(' ')[0]}`,
      city: '',
      isSeed: false,
      seedRank: null,
      isTest: true,
      paymentStatus: getTeamPaymentStatus(status, status),
      paymentMethod: 'PIX',
      paidAmount: 0,
      paymentNotes: 'Dupla de teste',
      createdAt: new Date().toISOString(),
      player1: player(a),
      player2: player(b),
    });
  }
  return created;
}
