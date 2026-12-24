(function () {
  var root = Folder("__ROOT__"),
    log = File(root + "/photoshop.txt"),
    old = app.displayDialogs,
    src,
    doc;
  function note(m) {
    log.open("a");
    log.encoding = "UTF8";
    log.writeln(m);
    log.close();
  }
  try {
    app.displayDialogs = DialogModes.NO;
    note("Photoshop " + app.version);
    src = app.open(File(root + "/input.psd"));
    doc = src.duplicate("MAP00-export");
    src.close(SaveOptions.DONOTSAVECHANGES);
    src = null;
    note(
      doc.width.as("px") +
        " " +
        doc.height.as("px") +
        " " +
        doc.resolution +
        " " +
        doc.colorProfileType +
        " " +
        doc.layers.length
    );
    for (var i = 0; i < doc.layers.length; i++)
      note(i + " " + doc.layers[i].name + " " + doc.layers[i].visible);
    if (
      doc.layers[0].name !== "Граница Фенвальда" ||
      doc.layers[1].name !== "Провки" ||
      doc.layers[2].visible ||
      doc.layers.length !== 5
    )
      throw Error("Unexpected stack");
    function save(name) {
      var opt = new PNGSaveOptions();
      opt.interlaced = false;
      opt.compression = 3;
      doc.saveAs(
        File(root + "/" + name + ".png"),
        opt,
        true,
        Extension.LOWERCASE,
      );
      note(name);
    }
    save("reference");
    doc.layers[0].visible = false;
    doc.layers[1].visible = false;
    save("physical");
    doc.layers[0].visible = true;
    doc.layers[1].visible = true;
    doc.layers[3].visible = false;
    doc.layers[4].visible = false;
    save("borders");
    doc.layers[0].visible = false;
    save("provinces");
    note("OK");
  } catch (e) {
    note("ERROR " + e + " line " + e.line);
    throw e;
  } finally {
    if (doc) doc.close(SaveOptions.DONOTSAVECHANGES);
    if (src) src.close(SaveOptions.DONOTSAVECHANGES);
    app.displayDialogs = old;
  }
})();
