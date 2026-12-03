mod lyrics;
mod media;
mod shell;

use lyrics::{
    lyrics_cancel_lookup, lyrics_dictionary_install, lyrics_dictionary_remove,
    lyrics_dictionary_status, lyrics_lookup, lyrics_pronounce,
};
use media::{media_control, media_set_enabled, media_snapshot};

use shell::{
    ArrowsState, FocusState,
    catskin::{CatSkinState, cat_skin_clear, cat_skin_data, cat_skin_save},
    catwin::{CatWinState, cat_free},
    display::{DisplayState, display_apply, display_monitors},
    hit_test::{HitState, set_face_sampling, set_hit_rect, set_pinned},
    keyboard_focus,
    memory::memory_low,
    notch_arrows,
    notchblur::{BlurState, frost_state},
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            shell::handle_single_instance(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(lyrics::Dictionary::default())
        .manage(lyrics::Resolver::default())
        .manage(media::Playback::default())
        .manage(DisplayState::default())
        .manage(HitState::default())
        .manage(BlurState::default())
        .manage(FocusState::default())
        .manage(ArrowsState::default())
        .manage(CatSkinState::default())
        .manage(CatWinState::default())
        .setup(|app| {
            shell::init_shell(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            media_snapshot,
            media_set_enabled,
            media_control,
            lyrics_lookup,
            lyrics_cancel_lookup,
            lyrics_pronounce,
            lyrics_dictionary_status,
            lyrics_dictionary_install,
            lyrics_dictionary_remove,
            set_hit_rect,
            set_face_sampling,
            set_pinned,
            keyboard_focus,
            notch_arrows,
            frost_state,
            memory_low,
            display_monitors,
            display_apply,
            cat_skin_save,
            cat_skin_clear,
            cat_skin_data,
            cat_free,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(windows)]
            if matches!(_event, tauri::RunEvent::Exit) {
                use tauri::Manager;
                _app.state::<media::Playback>().disable();
            }
        });
}
