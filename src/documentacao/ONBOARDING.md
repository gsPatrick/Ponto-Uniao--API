# Rodar no seu computador

Precisa de Node 22 ou mais novo e PostgreSQL 16.

```bash
npm install
createdb ponto_uniao_dev
createdb ponto_uniao_test
npm run env:criar      # cria .env e .env.test com chaves próprias
npm run migrate
npm run dev            # http://localhost:3333/api/v1
npm run smoke:test     # em outro terminal: confere se responde
```

## Primeira conta

Pelo site, em **Criar conta**. Enquanto `EMAIL_MODO=registro`, nenhum e-mail sai: o código de confirmação aparece no terminal da API.

Para aprovar cadastros é preciso uma conta da equipe:

```bash
npm run equipe:criar -- pessoa@exemplo.com
npm run equipe:dono -- pessoa@exemplo.com   # só para quem vai cuidar do gateway de pagamento
```

A senha é pedida na hora e não aparece na tela. A equipe sempre entra com código.

## Banco

- `npm run migrate` aplica o que falta. `npm run migrate:undo` desfaz a última e **apaga os dados** das tabelas dela.
- Nunca mude um model sem criar a migração. Anote em `Registo_Migracoes.md`.

## Testes

`npm test` usa só o banco de `.env.test` e se recusa a rodar se o nome não terminar em `_test`, porque limpa as tabelas.

## Registros

Saem no terminal, em JSON. Senha, token, código, CPF e chave Pix não são escritos, com uma exceção: o e-mail do modo `registro`, que só existe fora de produção.

## Segredos

`.env` e a pasta `armazenamento/` ficam fora do repositório. **Guarde `CHAVE_DADOS`**: sem ela, CPF, chave Pix e documentos não podem mais ser lidos.
