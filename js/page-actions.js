(() => {
    'use strict';

    const actions = [
        ['click', () => FFS.openSavePresetModal()],
        ['click', () => FFS.openSavePresetModal(true)],
        ['click', () => FFS.printOrder()],
        ['click', () => FFS.setViewMode('split')],
        ['click', () => FFS.setViewMode('2d')],
        ['click', () => FFS.setViewMode('3d')],
        ['click', () => document.getElementById('quick-start-help').showModal()],
        ['click', () => FFS.exportPresetsJSON()],
        ['click', () => FFS.triggerImportPresets()],
        ['click', () => FFS.deleteSelectedPreset()],
        ['click', function () { FFS.switchTab('geo', this); }],
        ['click', function () { FFS.switchTab('proc', this); }],
        ['click', function () { FFS.switchTab('om', this); }],
        ['click', function () { FFS.switchTab('check', this); }],
        ['click', () => FFS.autoFixPerfSymmetry()],
        ['click', () => FFS.autoFixSymmetry('gusset')],
        ['click', () => FFS.autoFixSymmetry('fromE1')],
        ['click', () => FFS.triggerUploadOM()],
        ['click', () => FFS.openCropModal()],
        ['click', () => FFS.clearArtwork()],
        ['click', () => FFS.resetArtworkCrop()],
        ['click', () => FFS.triggerUploadOM()],
        ['click', () => FFS.reset2DView()],
        ['click', () => FFS.setCameraPreset('iso')],
        ['click', () => FFS.setCameraPreset('front')],
        ['click', () => FFS.setCameraPreset('back')],
        ['click', () => FFS.setCameraPreset('top')],
        ['click', () => FFS.togglePlay()],
        ['click', () => FFS.animateFoldTo(0)],
        ['click', () => FFS.animateFoldTo(50)],
        ['click', () => FFS.animateFoldTo(100)],
        ['click', () => FFS.closeSavePresetModal()],
        ['click', () => FFS.closeSavePresetModal()],
        ['click', () => FFS.confirmSavePreset()],
        ['click', () => FFS.closeCropModal()],
        ['click', () => FFS.resetCropDraft()],
        ['click', () => FFS.closeCropModal()],
        ['click', () => FFS.applyCropModal()],
    ];
    for (const [index, [event, listener]] of actions.entries()) {
        const node = document.querySelector('[data-sx-action="' + (index + 1) + '"]');
        node?.addEventListener(event, listener);
    }
})();
