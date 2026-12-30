# Ligar a nuvem

O plano gratuito do Supabase basta. Só é preciso fazer isto uma vez.

1. Crie uma conta em <https://supabase.com> e um projeto (New project). Escolha
   a região **South America (São Paulo)**. A senha do banco não é usada pelo app:
   guarde-a no seu gerenciador de senhas.
2. Em **SQL Editor**, cole todo o conteúdo de
   [`migrations/20261230000000_inicio.sql`](migrations/20261230000000_inicio.sql)
   e clique em **Run**.
3. Em **Authentication > Users**, clique em **Add user > Create new user**.
   Informe seu e-mail, uma senha longa e marque **Auto Confirm User**.
4. Em **Authentication > Sign In / Providers**, desligue **Allow new users to
   sign up**. Assim ninguém mais cria conta no seu projeto.
5. Em **Connect**, no alto da página, copie a **Project URL** e a **Publishable
   key** (`sb_publishable_...`). Nunca use a *secret key*: ela ignora as regras
   de acesso, e o build a recusa.
6. Na Vercel, em **Settings > Environment Variables** do projeto, cadastre:
   - `VITE_SUPABASE_URL`: a Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: a Publishable key
7. Em **Deployments**, no menu da última publicação, escolha **Redeploy**. As
   variáveis só entram no app em uma publicação nova.

## Esqueci a senha

No **SQL Editor**, troque a senha e o e-mail abaixo e clique em **Run**. Não
apague o usuário para criar outro: os dados dele seriam apagados junto.

```sql
update auth.users
set encrypted_password = extensions.crypt('SENHA NOVA', extensions.gen_salt('bf'))
where email = 'SEU E-MAIL';
```

## Projeto pausado

No plano gratuito, o Supabase pausa o projeto depois de uma semana sem uso. O
app continua funcionando com o que está no aparelho. Para voltar a sincronizar,
abra o projeto no painel e clique em **Restore project**.
