---
name: native-text
description: Read every text a person sees, in English and in Russian, as a native speaker of that language would, and remove what sounds translated or machine-written. Use when a string, a page's text, an error message, an invite message or a legal sentence is added, changed, translated or reviewed, or when asked to check the translation, the Russian, the wording or the copy, or to remove "AI slop". It reports a table of key, now, problem, corrected; it changes legal text never and other text only when asked to fix.
---

# Native text

Every text of teamusage exists in English and in Russian. Neither is a translation of the other: each is written
the way a person who thinks in that language would write it, and both say the same thing. This check finds the
texts that fail that, and says how each should read.

## What is read

- The pages' strings: `packages/server/web/src/**/strings*.ts`, `packages/server/web/src/i18n.ts`, and the other
  files a diff shows text in (for example `site/agree-line.ts`, `team/members-text.ts`, `format.ts`).
- The English that the HTML pages hold before the script runs (`packages/server/web/*.html`); tests hold it to the
  strings, so the two change together.
- The legal texts, `packages/server/web/src/legal/*.ts`. **They are the owner's.** Never change them; put what you
  find in a separate table "for the owner".
- Messages the client and the plugin print to a person. Trigger phrases in a skill's `description` are read by a
  model, not a person, and are not judged here.

In a review, read the texts the diff adds or changes. In an audit, read all of them.

## How to read

1. **Each language alone first.** Cover the other one. Ask of each text: would a native speaker have written this
   unprompted, on a product they use every day? Read the Russian aloud in your head; a calque is heard before it
   is seen.
2. **Then side by side.** Do the two say the same thing: the same fact, the same promise, the same placeholders
   (`{name}`, `{count}`), the same number? A Russian sentence may be built quite differently and still be right.
3. **Then in its place.** A button names its action; a heading names what is under it; an error says what happened
   and what to do next. A text that grew is looked at on a 320 px page (`break-ui`).

Taste alone is not a finding. A plain, correct sentence stays as it is; do not rewrite to show that you read it.

## Russian that sounds translated

- **English word order or grammar kept.** «Вы можете изменить это позже» for "You can change this later": Russian
  says «Это можно изменить позже». «Вы не имеете доступа» is «У вас нет доступа».
- **Possessives carried over.** "your team", "your code" do not always need «ваша», «ваш»; where the owner is
  obvious, Russian leaves it out or says «свой».
- **Passive and "to be" constructions.** «Команда была создана», «является», «был удалён пользователем»: use the
  active verb or a short form («Команда создана»).
- **Office language (канцелярит).** «осуществляется», «производится», «данный», «в случае если», «на данный
  момент», «в целях», «посредством», chains of nouns in the genitive. Say it with a verb.
- **"Successfully" and "please".** «успешно сохранено» is «сохранено»; «пожалуйста» does not belong in an error
  or on a button.
- **Buttons and menus** are infinitives («Создать команду», «Удалить»), not imperatives with «вы» and not nouns.
- **Numbers and their nouns** agree in all three forms (1 участник, 2 участника, 5 участников), also for 11 to 14
  and for 0.
- **Typography.** Quotes are «ёлочки»; a dash between words is a тире with spaces (« — »), a hyphen only inside
  a word; no Title Case in headings; no full stop after a heading or a button; «вы» in lower case.
- **Borrowed words** where a Russian one exists and reads better. The glossary's words are decided and stay:
  участник, устройство, отправка, команда, дашборд, владелец, администратор, наблюдатель.
- **The same thing named two ways** on one page, or a glossary word replaced by a synonym.

## Machine-written text, in either language

- **Filler openers and closers:** "Please note that", "It's worth mentioning", "In order to", «Обратите внимание,
  что», «Стоит отметить», a last sentence that repeats the first.
- **Words that promise instead of saying:** "seamlessly", "effortlessly", "simply", "easily", "powerful",
  "robust", "leverage", "streamline", "unlock", "experience", "solution"; «легко», «просто», «мгновенно»,
  «удобно», «мощный», «бесшовно», «решение», «функционал», «возможности».
- **Rhetorical shapes:** "not just X, but Y" / «не просто X, а Y»; three adjectives or three verbs in a row for
  rhythm; a question the text then answers itself; a dramatic dash before the last word.
- **Tone the product does not have:** exclamation marks, emoji, "Oops", "Whoops", apologies ("We're sorry,
  but"), "Let's", "Great news", cheerfulness in an error.
- **Hedges:** "may potentially", "might be able to", «возможно, может», where the product knows the answer.
- **A sentence under a heading that only restates the heading**, or one that explains what the control beside it
  already shows.
- **English typography:** straight quotes where the text has curly ones elsewhere, a hyphen for a dash, Title
  Case on some buttons and sentence case on others.

A Russian тире as the link between subject and predicate («Этот сервер — не teamusage.dev») is correct Russian,
not a dramatic dash.

## What is reported

One table for the product's texts and one for the legal texts; a row only for a text that should change.

| key (file and name) | now | problem (a few words) | corrected |
|---|---|---|---|

Above the tables: how many texts were read in each language and how many rows each table has. If nothing should
change, say so in one line. Give the corrected text in full, ready to paste, with its placeholders kept.

## When asked to fix

Change the string and, where the HTML holds the same English, the HTML with it; run the tests that hold the two
together and the ones that hold both languages to equal keys and placeholders. Legal texts are changed only on
the owner's exact words. A text that became longer is checked at 320 px.
