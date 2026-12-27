# DB Futevôlei

Gestão de torneios de futevôlei: categorias, duplas, pagamentos, sorteio, chaves em eliminatória dupla, programação e página pública com placares ao vivo.

- `/`: lista dos torneios publicados
- `/t/nome-do-torneio`: página dos atletas (jogos, chave, duplas, pódio e inscrição)
- `/admin`: painel da organização

Roda na Cloudflare: Workers (site e API), D1 (banco de dados) e Durable Objects (placar ao vivo). O painel tem login próprio, com usuário e senha.

## Rodar no computador

Precisa do Node.js 22 ou mais novo. No Windows, use uma pasta de caminho curto, como `C:\projetos\DBFutevolei`: o banco local não abre em caminhos muito longos.

```powershell
npm install
```
```powershell
Copy-Item .dev.vars.example .dev.vars
```
```powershell
npm run db:local
```
```powershell
npm run dev
```

O painel abre em http://localhost:5173/admin já como administrador de teste. Esse atalho só existe em `localhost`.

Testes: `npm test` e, com o servidor ligado, `npm run test:api`.

## Publicar pela primeira vez

> Enquanto o projeto estiver ligado à Vercel, juntar estas mudanças na `main` faz a Vercel publicar um site **sem banco de dados**. Publique na Cloudflare e confira tudo antes; depois desligue o projeto na Vercel.

1. **Entrar na sua conta Cloudflare**: `npx wrangler login`
2. **Criar o banco**: `npx wrangler d1 create dbfutevolei`. Copie o `database_id` mostrado para o `wrangler.jsonc`, dentro de `d1_databases`: `"database_id": "..."`.
3. **Criar as tabelas**: `npm run db:remote`
4. **Publicar**: `npm run deploy`. O comando mostra o endereço do site. O painel continua fechado até o passo 5.
5. **Criar o administrador**:
   - rode `npx wrangler secret put SETUP_CODE --name dbfutevolei` e digite um código de pelo menos 10 caracteres (nada aparece na tela enquanto você digita);
   - abra `/admin` no site, informe esse código e escolha seu usuário e sua senha. Essa tela só funciona enquanto não existe administrador.

As outras pessoas da equipe são cadastradas em **Usuários & Permissões**, cada uma com usuário, senha e permissões.

**Senha esquecida:** um administrador define outra em **Usuários & Permissões**. Se o único administrador esquecer a dele, apague esse usuário no banco e repita o passo 5 (os torneios não são afetados): `npx wrangler d1 execute DB --remote --command "DELETE FROM users WHERE username = 'nome-do-usuario'"`

## Trazer os dados do site antigo

Os dados do site antigo ficam no navegador de quem os cadastrou. Nesse mesmo navegador, abra o site antigo, vá em **Configurações & Backup** e baixe o arquivo. No painel novo, use **Configurações & Backup → restaurar**. O backup vira um torneio novo, ainda não publicado.

## Atualizar depois

Se houver arquivo novo em `migrations/`, rode `npm run db:remote` antes de `npm run deploy`.
