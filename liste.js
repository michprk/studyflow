// Liste d'attente. Tant que « envoi » est vide, la liste reste cachée sur le site en ligne
// et ne s'affiche que sur l'ordinateur local, pour la regarder. Rien n'est alors envoyé.
window.LISTE = {
  envoi: "", // adresse « formResponse » du formulaire Google
  champs: { email: "", qui: "" }, // « entry.123456 » de chaque question
  contact: "", // adresse e-mail de Studyflow, affichée sur la page vie privée
};
if ((window.LISTE.envoi && window.LISTE.contact) || ["localhost", "127.0.0.1"].includes(location.hostname))
  document.documentElement.classList.add("avec-liste");
