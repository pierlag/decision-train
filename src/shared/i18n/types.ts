/** Texte bilingue statique (noms de lieux, libellés d’énumérations) : les deux langues sont connues à la création. */
export interface LText {
  readonly fr: string;
  readonly en: string;
}

/** Variantes de pluriel : `one` quand la catégorie plurielle de `n` (règles Intl de la langue) est « one ». */
export interface Plural {
  readonly one: string;
  readonly other: string;
}

export type Variant = string | Plural;

/** Entrée de catalogue : un texte (ou un pluriel) par langue, avec des marqueurs `{nom}` identiques dans les deux. */
export interface Entry {
  readonly fr: Variant;
  readonly en: Variant;
}

export type Catalog = Readonly<Record<string, Entry>>;
