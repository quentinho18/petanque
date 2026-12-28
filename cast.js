// Fiches des joueurs. point et tir : notes sur 10. atout : effet réel en jeu (voir la fonction edge de game.js).
// Les cinq premiers gardent leur numéro : les parties enregistrées s'y réfèrent.
const CHARS = [
  { name: 'Lucette', nick: 'L’œil de lynx', point: 5, tir: 9, atout: 'Plein fer', key: 'lynx', does: 'Ses carreaux et ses palets passent même quand son tir n’est pas tout à fait parfait.', bio: 'Tireuse née. Elle annonce le carreau avant de lancer.', bg: '#e9a7a0',
    look: { shirt: 0xd8567a, pants: 0x3d4f78, hair: 0xe4ddd2, style: 'bun', hat: 'none', glasses: 0xb03050, tall: .95 } },
  { name: 'Marcel', nick: 'Le métronome', point: 7, tir: 6, atout: 'Régulier', key: 'regulier', does: 'Il ne rate jamais complètement un lancer.', bio: 'Quarante ans de concours, toujours le même geste.', bg: '#a9c6dd',
    look: { shirt: 0xf4f0e2, pants: 0x3f5b7f, hair: 0xcfc8ba, hat: 'cap', cap: 0x5b5146, belly: .155, mous: true } },
  { name: 'Titin', nick: 'Tête brûlée', point: 4, tir: 8, atout: 'Fonceur', key: 'fonceur', does: 'En face, il tire presque à chaque fois. Son tir est plus précis si le point est à l’adversaire.', bio: 'Pointer, c’est pour les autres.', bg: '#f0b95f',
    look: { shirt: 0x2f7f86, pants: 0xe0d2ae, hair: 0x4a2a1a, hat: 'cap', cap: 0xd8432b, beard: true } },
  { name: 'Nine', nick: 'Main de velours', point: 9, tir: 4, atout: 'Première boule', key: 'premiere', does: 'Sa première boule de chaque mène est deux fois plus précise.', bio: 'Elle pose la boule comme on pose une tasse.', bg: '#bcd6a4',
    look: { shirt: 0xf2c14a, pants: 0x3e6f9a, hair: 0x6a3d22, style: 'long', hat: 'straw', cap: 0xe8cf8c, skirt: true, tall: .96 } },
  { name: 'Fernand', nick: 'Sang-froid', point: 6, tir: 7, atout: 'Sous pression', key: 'froid', does: 'Il est plus précis quand l’adversaire tient le point.', bio: 'Plus la mène est tendue, plus il sourit.', bg: '#d9c39a',
    look: { shirt: 0x6f9a5a, pants: 0xcdbb92, hair: 0x9a948a, hat: 'beret', cap: 0x2f3d55, belly: .15, mous: true } },
  { name: 'Marius', nick: 'Le fanfaron', point: 6, tir: 7, atout: 'En confiance', key: 'confiance', does: 'Après un lancer réussi, le suivant est nettement plus précis.', bio: 'Il raconte encore son carreau de l’an dernier.', bg: '#e59a72',
    look: { shirt: 0xf3efe2, pants: 0x7b3f35, hair: 0x2b211c, hat: 'none', style: 'short', mous: true, belly: .165, skin: 0xb87d56 } },
  { name: 'Odette', nick: 'La patronne', point: 8, tir: 5, atout: 'Finisseuse', key: 'derniere', does: 'Sa dernière boule de chaque mène est deux fois plus précise.', bio: 'Elle garde toujours le meilleur pour la fin.', bg: '#c6a9d2',
    look: { shirt: 0x7a4f97, pants: 0x2f2b3d, hair: 0xb7562c, style: 'curly', hat: 'none', skirt: true, belly: .15, tall: .94 } },
  { name: 'Joris', nick: 'Le roi de la sautée', point: 5, tir: 9, atout: 'À la sautée', key: 'sautee', does: 'Il tire une boule cachée derrière une autre : il passe par-dessus, avec deux fois plus de précision.', bio: 'Cachée derrière une autre ? Il la déloge quand même.', bg: '#9fb7b0',
    look: { shirt: 0x1d1d21, pants: 0x5a5d66, hair: 0x453325, skin: 0xe3b08e, brow: 0x2a1b13, fine: true, hood: 0x9b9388, chain: true, tall: 1.03 } },
  { name: 'Zoé', nick: 'La fantasque', point: 7, tir: 8, atout: 'Tout ou rien', key: 'fantasque', does: 'Une fois sur deux elle est géniale, l’autre fois elle est distraite.', bio: 'Trois mois de pétanque et déjà des miracles.', bg: '#8fd0cf',
    look: { shirt: 0xff7a4d, pants: 0x4a78a8, hair: 0x1f1714, style: 'long', hat: 'cap', cap: 0xf6f1e4, skin: 0x8f5a3b, tall: .97 } },
  { name: 'Papé', nick: 'Le doyen', point: 9, tir: 3, atout: 'Remontada', key: 'remonte', does: 'Il est plus précis quand son équipe est menée au score.', bio: 'Il connaît chaque caillou de la place.', bg: '#e8d59f',
    look: { shirt: 0xe9e2d0, pants: 0x6a5a48, hair: 0xf2efe8, hat: 'beret', cap: 0x23201f, glasses: 0x3a3230, mous: true, skin: 0xd09a76, tall: .93 } },
  { name: 'Quentin', nick: 'L’homme du money time', point: 8, tir: 8, atout: 'Score serré', key: 'serre', does: 'En fin de partie, quand le score est serré, il est deux fois plus précis.', bio: 'Plus la fin approche, moins il tremble.', bg: '#e3cfa0',
    look: { shirt: 0x1b1c20, pants: 0x24252b, hair: 0x3a2e27, skin: 0xe0ab8b, brow: 0x2b201a, fine: true, stubble: true, brush: true, glasses: 0x15161a, zip: true, stripes: 0xf3f1ec, belly: .14, tall: 1.02 } },
];
const ME = CHARS.length - 1; // personnage du joueur au départ ; il peut en incarner n'importe quel autre
