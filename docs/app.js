// Encerra a prévia local somente no endereço usado nos testes deste balcão.
if (location.origin === "http://127.0.0.1:49327") {
  const key = "makerscan.pages.demo.v1";
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
    for (const user of ["demo", "MakerLab"]) {
      localStorage.removeItem("makerscan.labels.v1./." + user);
    }
  } finally {
    location.replace("http://127.0.0.1:4873/");
  }
}
