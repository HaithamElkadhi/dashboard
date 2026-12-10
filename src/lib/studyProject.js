export const STUDY_PROJECT_FILTERS = [
  { key: 'studyLevels', label: "Type d’études", choices: ['Master', 'Licence', 'Formation', 'PhD', 'Autre opportunité'] },
  { key: 'studyLanguages', label: "Langue d’études", choices: ['Anglais', 'Italien', 'Indifférent'] },
  { key: 'studyFields', label: 'Domaine', choices: ["Ingénierie & Technologie","Informatique, Data & IA","Commerce, Gestion, Finance & Économie","Santé, Médecine & Pharmacie","Psychologie","Droit, Sciences politiques & Relations internationales","Architecture, Design, Arts & Marketing","Sciences, Agriculture & Environnement","Langues, Communication & Éducation","Autre"] },
];

const levels = { master: 'Master', bachelor: 'Licence', licence: 'Licence', 'formation-prof': 'Formation',
  formation: 'Formation', phd: 'PhD', researcher: 'Autre opportunité', 'autre opportunité': 'Autre opportunité' };
const languages = { english: 'Anglais', en: 'Anglais', anglais: 'Anglais', italian: 'Italien', it: 'Italien',
  italien: 'Italien', indifférent: 'Indifférent' };
const levelValues = { Master: 'Master', Licence: 'Bachelor', Formation: 'formation-prof', PhD: 'Phd',
  'Autre opportunité': 'Autre opportunité' };
const languageValues = { Anglais: 'English', Italien: 'Italian', Indifférent: 'Indifférent' };
const lookup = (map, value) => Object.hasOwn(map, value.trim().toLowerCase()) ? map[value.trim().toLowerCase()] : value;

export function readStudyProject(entryLevel, programLanguages, category) {
  const normalize = (values, map) => [...new Set((Array.isArray(values) ? values : []).map(value => lookup(map, value)))];
  return {
    studyLevels: normalize(entryLevel, levels),
    studyLanguages: normalize(programLanguages, languages),
    studyFields: category ? [category] : [],
  };
}

export function writeStudyChoices(key, choices) {
  const map = key === 'studyLevels' ? levelValues : languageValues;
  return choices.map(choice => Object.hasOwn(map, choice) ? map[choice] : choice);
}
