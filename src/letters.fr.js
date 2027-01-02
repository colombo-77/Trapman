// French letters, for the parts of the group that write French (TRAP_LANGUAGE=fr). They
// have the form of letters.js. In French, "de", "que", "le", "la" elide before a vowel or
// a silent h, and placeholder names are filled in later. Never place those words before
// {who} or {sys}; use prepositions that do not elide ("avec", "pour", "par", "chez", "sur",
// "dans", "via"). All towns start with a consonant so "à {town}" and "de {town}" read well.
import { list } from './letters.js';

const words = (s) => s.trim().split(/\s+/);

const AFFAIRS = {
  access: list(`
Accès pour l'équipe du week-end
L'équipe du week-end à {town} ne peut pas ouvrir {sys}. Les anciens comptes ont été coupés avant la mise en route des nouveaux.
J'ai demandé à {who} de rouvrir les anciens accès jusqu'à lundi. Combien de personnes tournent sur ce créneau ?
Trois personnes. Deux entrent depuis ce matin, mais la troisième attend encore un code qui n'arrive sur aucun téléphone.
Le code part encore vers l'ancien numéro. Envoie le nouveau et je règle cela en cinq minutes.
Le numéro vient de partir par SMS. {who} reste au bureau jusqu'à dix-huit heures pour tester.

Mot de passe partagé encore repéré
À {town}, deux personnes entrent dans {sys} avec le même mot de passe, car le second compte n'a jamais été commandé.
On ne peut pas laisser cela durer. Donne leurs noms, je demande le second compte dès aujourd'hui.
C'est {who} avec le collègue au bureau voisin. Sans second accès, ils continuent sur le compte commun.
Le compte est ouvert. Merci de faire changer l'ancien mot de passe tout de suite.
C'est fait, chacun utilise maintenant son propre identifiant.

Connexion bloquée depuis lundi
{sys} refuse mon mot de passe depuis lundi. Quelque chose renvoie l'ancien toutes les dix minutes et verrouille mon accès.
Cela ressemble à un script. As-tu déjà enregistré ton mot de passe dans une tâche planifiée ?
Oui, l'an dernier, sur une machine à {town}. {who} sait laquelle exactement.
J'ai levé le verrou et coupé cette tâche. Elle aura son propre jeton cette semaine.
Je peux entrer de nouveau, merci. Cette fois je n'ai mis mon mot de passe nulle part.

Accès pour une nouvelle recrue
La nouvelle collègue à {town} attend son accès sur {sys} depuis mardi. La demande est validée, mais personne ne la traite.
Je ne vois aucun formulaire dans ma file. Lequel avez-vous rempli ?
Celui qui traîne sur l'intranet. {who} a signé lundi matin.
C'est l'ancien modèle, il n'aboutit plus nulle part. J'ai créé le compte sans attendre, tu enverras le bon formulaire ensuite.
Elle est connectée. Le bon document suit par courriel.

Liste des accès pour l'audit
Les auditeurs réclament la liste complète des droits en écriture sur {sys}. Le fichier du dossier date de l'an dernier.
Je sors un export à jour cet après-midi. Veulent-ils aussi les comptes de service ?
Oui, tout. Nous avons revu la liste avec {who}, et onze personnes de {town} ne devraient plus y figurer.
Neuf ont déjà été retirées. Pour les deux restantes, il faut l'accord écrit de leur responsable.
J'ai les deux accords signés. Retire-les et j'envoie le fichier.
`),
  payments: list(`
Lot de paiements bloqué
Le lot de paiements pour {town} est encore en attente. Les montants sont bons, mais le second valideur est parti à l'automne.
{who} peut valider à sa place. J'ai demandé la mise à jour dans {sys}.
Merci. Les droits sont actifs, mais avec l'ancien plafond : les deux gros virements restent bloqués.
J'ai relevé le plafond pour la journée. Pourras-tu vérifier demain qu'il est revenu à la normale ?
Les deux virements sont partis et le plafond est déjà revenu au seuil habituel.

Écart avec le relevé bancaire
Le rapprochement bancaire de {town} montre encore le même écart que le mois dernier. {sys} compte une facture en double.
Tu sais laquelle ? Le mois dernier c'était un fichier livré en deux morceaux.
Trouvée avec {who}. Après un dépassement de délai, le fichier a été renvoyé et rien ne bloque les doublons.
Je passe donc l'écriture à la main pour cette fois. Il faudra ajouter une vérification sur le nom du fichier.
La vérification tourne depuis hier. Plus besoin d'écriture manuelle le mois prochain.

Double règlement sur une facture
Un fournisseur de {town} a reçu deux fois le règlement d'une même facture. Le premier partait via {sys}, le second a été saisi à la main.
Qui a fait la seconde saisie ? Ce fournisseur ne devrait jamais être réglé manuellement.
C'était {who}, le jour où {sys} était en panne. Ils remboursent, mais demandent un courrier explicatif.
Le courrier est signé et parti. Préviens-moi dès que le virement revient.
Il est arrivé ce matin, montant complet.

Changement d'heure limite bancaire
La banque a avancé son heure limite. Tout ce qui part via {sys} après quinze heures bascule au lendemain.
Depuis quand ? Deux clients de {town} ont déjà appelé pour savoir où passe leur argent.
Depuis le premier du mois. Le courrier est arrivé quand {who} était en congé.
J'ai demandé une dérogation en attendant d'avancer la tâche. Réponse attendue jeudi.
La banque a refusé. Le lot démarre désormais à treize heures au lieu de quatorze heures trente.

Nouveau RIB fournisseur
Un fournisseur de {town} a mis de nouvelles coordonnées bancaires sur sa dernière facture. Est-ce légitime ?
Ne change rien avant d'avoir appelé. Utilise le numéro enregistré dans {sys}, pas celui écrit sur la facture.
Nous avons appelé, {who} a eu la comptabilité. Ils ont bien changé de banque.
Alors demandons un courrier officiel, puis nous saisirons le changement à deux.
Le courrier est arrivé. On le saisit demain à dix heures ?
`),
  wallet: list(`
Réserve : contrôle mensuel
Le contrôle mensuel sur la réserve ne tombe pas juste. {sys} affiche un transfert en trop par rapport au relevé préparé par {who}.
Quelle est la date ? En été, nous avons fait un petit envoi pour tester le nouvel appareil.
Oui, c'est celui-là. Il doit pourtant rester dans la liste.
Je l'ai ajouté avec une note. {who} repasse signer le relevé cet après-midi.
Signé. Les comptes retombent juste.

Mise à jour du boîtier de signature
Le boîtier de signature à {town} réclame une mise à jour. En attendant, on ne peut signer qu'avec les deux autres.
Attends le départ du paiement de jeudi, ensuite {who} peut s'en occuper.
Le paiement est parti et la mise à jour est finie. Il faut maintenant réenregistrer l'appareil dans {sys}.
C'est fait. Fais un essai de signature avant de le remettre au coffre.
Essai validé, le boîtier est rangé au coffre.

Qui garde la deuxième part ?
Depuis le déménagement à {town}, qui détient la deuxième part ? {sys} indique encore {who}.
Elle a été remise pendant la semaine du déménagement. Elle doit être au coffre, sous pli scellé.
Je suis allé voir. L'enveloppe est bien au coffre et le scellé est intact.
Très bien, seule la fiche était fausse. Je fais corriger le nom.
C'est corrigé, avec la date du contrôle en face.

Plafond du portefeuille chaud
Le plafond a été relevé pour la campagne puis jamais abaissé. {sys} garde encore l'ancien montant haut.
La campagne est terminée depuis longtemps. Qui a demandé à le laisser ainsi ?
On préfère le garder jusqu'à la fin du trimestre pour les remboursements, d'après {who}.
Je veux voir cette décision écrite et datée.
La note est dans le dossier. Le plafond redescend au premier du mois.

Rotation de part
La deuxième part a tourné jeudi, la copie dans {sys} est donc périmée. Ne l'utilisez plus, elle bloque la fiche.
Compris. La nouvelle copie est-elle vérifiée ?
Oui, {who} a vérifié ce matin. Il reste à supprimer l'ancienne.
Supprimée. Tu peux vérifier qu'aucune tâche ne pointe encore dessus ?
Rien ne reste attaché. La rotation est terminée.
`),
  people: list(`
Prime de nuit en retard
La nouvelle prime de nuit a démarré le premier du mois, mais {sys} calcule encore l'ancien taux. Onze personnes à {town} sont touchées.
C'est vous ou nous qui corrigeons ? Je n'ai vu que la note interne.
C'est saisi, {who} vient de le faire. Le rattrapage passera sur la prochaine paie.
On peut prévenir les onze personnes ? Deux m'ont déjà écrit.
Oui, dis-leur que cela apparaîtra sur une ligne à part du bulletin.

Solde de congés faux
Depuis la migration vers {sys}, trois personnes de {town} voient un mauvais solde de congés.
Tu peux m'envoyer les trois noms ? J'ai encore l'export d'avant migration.
Envoyés dans une note séparée. Il manque une vieille fiche, {who} cherche dans les archives.
Les trois soldes sont corrigés. L'import avait oublié les jours reportés de l'an dernier.
Ils ont vérifié, tout colle maintenant. Merci.

Copies de contrats pour l'assurance
L'assureur demande les contrats signés. Dans {sys}, je n'ai trouvé que les brouillons.
Les originaux papier sont dans l'armoire à {town}. Il en faut combien ?
Quatre contrats, tous de l'an dernier. Quelqu'un sur place peut-il numériser ?
Numérisés et classés par {who} dans le dossier d'assurance.
Bien reçus par l'assureur, rien d'autre n'est demandé.

Contrats sortis sur la mauvaise imprimante
Deux contrats de {town} sont sortis sur la mauvaise imprimante. Je les ai récupérés. Qui a pu les voir ?
Ils sont restés là dix minutes. Seul {who} était dans la pièce.
Je détruis ces feuilles et je relance l'impression. {sys} garde encore cette imprimante par défaut.
J'ai changé le réglage par défaut, maintenant il demande à chaque envoi.
C'est plus sûr ainsi. Les deux contrats sont signés.

Doublons dans la liste des primes
Deux noms reviennent deux fois sur la liste des primes de {town}. Peux-tu vérifier avant l'import dans {sys} ?
J'ai regardé. Pour l'un, ce sont bien deux homonymes différents.
Et pour l'autre ? On pense à une erreur, {who} est du même avis.
Oui, c'est un doublon. J'ai retiré la seconde ligne et ajouté les matricules.
Le total retombe juste. Je transmets à la paie.
`),
  systems: list(`
Certificat bientôt expiré
Le certificat pour {sys} expire dans neuf jours. Les rappels tombent dans une boîte que personne ne lit.
J'ai commandé le nouveau. Qui peut le poser sur le serveur à {town} ?
{who} peut s'en charger, mais pas avant mercredi.
Mercredi ira très bien. Le fichier est à l'endroit habituel.
Posé, {sys} affiche le nouveau certificat. Les rappels partent désormais vers toute l'équipe.

Disque plein
Le disque du serveur pour {sys} est encore plein. Les vieux journaux ont été purgés, {who} dit que cela tient deux semaines.
Qu'est-ce qui le remplit si vite ? Il était à moitié vide cet été.
Une seule ligne écrite chaque seconde. L'éditeur connaît le défaut.
Je leur ai demandé une date de correctif. En attendant je baisse le niveau de journal.
Cela fonctionne : seulement un pour cent de pris depuis.

À qui est cette machine ?
Un serveur répond encore à {town}, mais personne ne sait à quoi il sert. {sys} en dépend peut-être.
Absent de l'inventaire. On l'arrête une heure pour voir qui appelle ?
Testé à midi : {sys} s'est effectivement coupé.
Il lui faut donc un responsable et un remplaçant. Je le prends en charge en attendant.
Merci. Je l'ai inscrit à ton nom dans l'inventaire, {who} est au courant.

Sauvegarde en retard
La sauvegarde pour {sys} a quatre jours de retard, alors que la tâche indique que tout va bien.
Étrange. Quand tourne-t-elle, et que vérifie-t-elle vraiment ?
À deux heures du matin. Elle vérifie juste que le fichier existe, pas son ancienneté.
Ajoute une alerte sur la date, je lance une sauvegarde complète manuellement.
Terminée. {who} a corrigé la tâche pour alerter dès qu'un jour manque.

Restauration envoyée au mauvais endroit
Le test de restauration pour {sys} a atterri au mauvais endroit, sur une machine de {town} accessible aux partenaires.
Coupez-la du réseau tout de suite. Contenait-elle des données réelles ?
Coupée. Données de la veille, donc oui. {who} analyse les journaux.
Il me faut savoir avant ce soir si quelqu'un a lu les fichiers, sinon nous devons déclarer l'incident.
Aucune lecture externe, seulement nos propres adresses dans les journaux. {who} envoie l'extrait.
`),
  ordinary: list(`
Salle pour jeudi
La grande salle à {town} est prise jeudi. On réserve la petite ou on décale à vendredi ?
Vendredi m'arrange mieux. Nous sommes combien ?
Sept. Seul {who} ne peut pas vendredi.
Restons donc sur jeudi dans la petite salle.
Parfait, elle est réservée de dix heures à midi.

Parking fermé
Le parking de {town} ferme deux semaines pour travaux. {who} répartit les places restantes.
Reste-t-il une place visiteur ? J'attends deux personnes mardi.
Uniquement dans la rue derrière le bâtiment. Je peux bloquer une de nos places si tu veux.
Une seule suffit, ils viennent ensemble. Merci.
La place 14 est pour toi. Au passage, les travaux sont prolongés d'une semaine.

Déjeuner de mercredi
Nous déjeunons mercredi avec les collègues venus de {town}. Tu te joins à nous ?
Avec plaisir. Où et à quelle heure ?
Au petit restaurant près du quai, à midi et demie. {who} réserve la table.
Je risque d'arriver dix minutes en retard, gardez-moi une place.
Bon moment. On essaie de refaire cela chaque mois.

Planning des congés d'été
Le tableau des congés à {town} est ouvert. Il faut au moins deux personnes présentes chaque jour.
Je voudrais les deux jours avant le pont.
{who} a déjà posé ces mêmes jours avant toi. Vous pouvez vous arranger ?
On s'est mis d'accord, je prends les deux jours juste après.
Très bien, le tableau est à jour dans le dossier commun.

Machine à café
La machine à café au deuxième étage à {town} est encore en panne. Le réparateur passe demain.
Encore ? C'est la troisième fois depuis l'été.
Cette fois il l'a emportée. En attendant, {who} prépare une cafetière le matin.
Il ne reste plus de gobelets non plus. On se fournit où ?
Dans l'armoire près de l'escalier. Une nouvelle machine est commandée.
`),
};

// A sentence that fits every affair, as in letters.js.
const more = (pick, ...key) => {
  const p = (l, k) => pick(l, ...key, k);
  return p([
    () => `${p(['Hier', 'Ce matin', 'La semaine dernière', 'Tout à l’heure'], 1)}, j'en ai parlé avec {who}.`,
    () => `Le ticket OPS-{ticket} est ouvert${p(['', ', si besoin', '. Merci de répondre aussi dedans', '. {who} suit le dossier'], 1)}.`,
    () => `Je suis ${p(['absent', 'en formation', 'à {town}', 'sur le créneau du soir'], 1)} à partir de ${p(['mardi', 'mercredi', 'jeudi'], 2)}, ${p(['écris quand même', 'appelle avant si possible', 'vois avec {who} entre-temps'], 3)}.`,
    () => `Si ${p(['un point reste flou', 'c’est plus simple', 'il faut plus de détails'], 1)}, ${p(['appelle-moi', 'je passe te voir', 'on en parle à midi', '{who} peut expliquer'], 2)}.`,
    () => p(['Désolé pour la réponse tardive.', 'Réponse rapide entre deux réunions.', '{who} est en copie.', 'Bonne semaine à toi.', '{who} passe le bonjour.'], 1),
  ], 0)();
};

export const FRENCH = {
  locale: 'fr', land: 'FR', AFFAIRS, more, reply: 'Re : ', word: 'facture',
  hi: ['Bonjour,', 'Bonjour {first},', 'Salut {first},', 'Salut,', 'Bonsoir,', 'Bonsoir {first},', '{first},'],
  bye: ['Cordialement,', 'Merci,', 'Bonne journée,', 'Bien cordialement,', 'À bientôt,', 'Salutations,'],
  lead: [
    'Tu peux vérifier directement sur {url} , clé {token} .',
    'J’utilise {token} sur {url} pour cela, en lecture seule uniquement.',
    'Les données sont sur {host} . Prends cet accès en attendant : {token} .',
    'Pour vérification : {url} , jeton {token} . Merci de ne pas le diffuser.',
    'Tout se trouve sur {url} . Mon accès {token} suffit pour consulter.',
  ],
  nolead: [
    'La suite figure dans ma note du {back}.',
    'Les détails sont dans mon envoi du {back}.',
    'Voir aussi ma note du {back}, avant le changement.',
    '', '', '', '',
  ],
  towns: ['Lyon', 'Marseille', 'Nantes', 'Bordeaux', 'Toulouse', 'Lille', 'Strasbourg', 'Rennes', 'Rouen', 'Dunkerque', 'Brest', 'Toulon'],
  first: words(`Chloé Zoé Léa Inès Hélène Céline Noémie Élodie Aurélie Amélie Gaëlle Valérie Bénédicte Sophie Claire Camille Manon Sarah Pauline Mathilde Julie Laura Marion Audrey Sandrine Delphine Émilie Nadia Karine Lucie
    Jérôme Théo Léo Sébastien Frédéric Stéphane Clément Cédric Rémi Loïc Benoît François Étienne Gaël Maël Raphaël Jérémy Mathieu Nicolas Julien Antoine Romain Maxime Lucas Bastien Olivier Arnaud Damien Xavier Vincent`),
  last: words(`Lefèvre Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Michel Garcia David Bertrand Roux Vincent Fournier Morel Girard André Lefebvre Mercier Dupont Lambert Bonnet Roussel Blanc Guérin Garnier Faure Chevalier Gauthier Perrin Morin Lemoine Marchand Dufour Masson Joly Noël Huet Carpentier Giraud Renard Picard Roche Meunier Régnier Ménard Bouché`),
};
