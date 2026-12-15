# CamillaDSP for Stream Deck

Control [CamillaDSP](https://github.com/HEnquist/camilladsp) from your Elgato Stream Deck. Switch listening presets with a key, adjust the main volume with keys or a dial, and monitor live audio processing statistics.

**[Download the latest release](https://github.com/alex-vyverman/camilladsp_streamdeck/releases/latest)** · [Connect to CamillaDSP](#connect-to-camilladsp) · [Troubleshooting](#troubleshooting)

<p align="center">
  <a href="docs/media/camilladsp-stream-deck.mp4?raw=true">
    <img src="docs/media/camilladsp-stream-deck.webp" width="400" alt="CamillaDSP on a Stream Deck +: adjusting volume, cycling through status readings and switching live meter channels">
  </a>
  <br>
  <a href="docs/media/camilladsp-stream-deck.mp4?raw=true"><strong>▶ Full Stream Deck + demo (54 seconds, MP4)</strong></a>
</p>

| I want to… | Action in Stream Deck | Control |
| --- | --- | --- |
| Switch between speaker, headphone or room correction presets | [Change configuration](#change-configuration) | Key |
| Turn the volume up or down by a fixed amount | [Main Volume Encoder](#volume-keys) | Key |
| Mute or unmute the main output | [Mute](#mute) | Key |
| Adjust volume or temporarily turn it down with DIM | [Main Volume Encoder](#volume-dial-and-dim) | Dial |
| Adjust or mute an auxiliary fader | [Aux Fader](#aux-fader) | Dial |
| Watch live input or output levels | [Level Meter](#level-meter) | Dial |
| Cycle through five live readings | [Status information](#status-information) | Key |

## What you need

- An Elgato Stream Deck with the **Stream Deck app 6.4 or later** on macOS 12 or later, or Windows 10 or later. Only the dial controls require a model with dials, such as Stream Deck +.
- A running CamillaDSP instance with its **WebSocket server enabled**. CamillaDSP can run on your computer or on another device, such as a Raspberry Pi.
- The address and WebSocket port of that instance. If you only know the address of your CamillaDSP web interface, check the server settings for the WebSocket port. The two ports may differ.
- For preset switching, a CamillaDSP configuration file in YAML format for each preset, accessible from the computer running Stream Deck.

## Install the plugin

1. Open the Stream Deck app.
2. Go to the [latest release](https://github.com/alex-vyverman/camilladsp_streamdeck/releases/latest). Under **Assets**, download **`com.alexander-vyverman.sdcamilladsp.streamDeckPlugin`**. The source code archives are not installers.
3. Double-click the downloaded file and confirm installation in Stream Deck.
4. Find **sdcamilladsp** in the actions list. If you don’t see the category, search for **Status information**.

## Connect to CamillaDSP

Start with a **Status information** key. It lets you check the connection without changing your volume or loading a preset.

1. Drag **sdcamilladsp → Status information** onto an empty key.
2. Select the key. In the settings panel below the layout, enter **CamillaDSP IP Address** and **CamillaDSP Port**.
3. Click **Test** or **test & save**. A successful test shows the CamillaDSP version and saves the connection for **all actions**.
4. Check the key. With a configuration loaded, it should show **Chunksize:** followed by a number.

| Where CamillaDSP runs | CamillaDSP IP Address | CamillaDSP Port |
| --- | --- | --- |
| On the same computer as Stream Deck | `localhost` | `1234` if that’s your configured port |
| On another device on your network | The device’s address, for example `192.168.1.50` | The WebSocket port configured on that device |

Enter just the host name or IP address. Leave out `http://`, `ws://`, the port and any path. Blank fields default to `localhost` and `1234` when you test. The plugin supports plain WebSocket connections (`ws://`).

**To change servers**, select any CamillaDSP action, click **edit settings**, enter the new address and port, then click **test & save**. All CamillaDSP keys and dials share this connection, including those on other profiles.

## Change configuration

Use one key per preset. For example, assign `Speakers.yaml` to one key and `Headphones.yaml` to another.

1. Drag **Change configuration** onto an empty key.
2. In **CamillaDSP Yaml config file**, choose the YAML file for that preset.
3. The key takes its title from the file name, without the extension. Use short names that are easy to read on the key.
4. Repeat for each preset. Press a key to send that configuration to CamillaDSP.

**Pressing the key loads the entire configuration.** Check your output routing and lower the listening level before trying a new preset. The key’s label identifies the assigned file; it does not indicate which preset is active.

Stream Deck reads the file each time you press the key, so edits apply on the next press. If you rename or move the file, select it again in Stream Deck.

### If CamillaDSP runs on another device

The computer running **Stream Deck** needs access to the YAML file. The device running **CamillaDSP** needs access to any files referenced inside it, such as convolution filters. The plugin sends the configuration, but does not copy those additional files.

For example, if Stream Deck runs on a Mac and CamillaDSP runs on a Raspberry Pi, select the YAML file on the Mac. Paths to filter files inside that configuration must work on the Pi.

## Volume keys

Despite its name, **Main Volume Encoder** works on regular keys too. Set up two keys for independent volume down and volume up controls.

1. Drag **Main Volume Encoder** onto an empty key.
2. Set **Volume up/down** to **DOWN**.
3. Set **Volume Step per push in dB**. Start with **1 dB** for fine adjustments.
4. Add the same action to a second key, choose **UP**, and select the same step size.

The **blue −** key lowers volume and the **green +** key raises it. Each press changes the main volume by the selected amount. The new volume appears below the speaker for three seconds, rounded to the nearest dB, then the **Down** or **Up** label returns.

For example, starting at **−30 dB**, one **UP** press with a 1 dB step changes the volume to **−29 dB**. A less negative number is louder.

## Mute

Drag **sdcamilladsp → Mute** onto an empty key. Press once to mute CamillaDSP’s main output and again to unmute it. The volume setting stays the same.

- **White speaker · Mute** — the main output is unmuted.
- **Red crossed-out speaker · Muted** — the main output is muted.
- **Set up** or **Offline** — check the [connection settings](#connect-to-camilladsp). The last speaker icon may be out of date.

The key checks CamillaDSP once a second while visible, so it also reflects changes made in other apps. Use **Mute** for silence or **DIM** to temporarily lower the volume.

## Volume dial and DIM

On a Stream Deck with dials, switch to the dial layout and drag **Main Volume Encoder** onto a dial. The step setting for keys does not affect the dial.

| Gesture | Result |
| --- | --- |
| Turn clockwise | Raise the main volume by 1 dB per tick. |
| Turn counterclockwise | Lower the main volume by 1 dB per tick. |
| Press once | **DIM ON** lowers the volume by up to 20 dB. |
| Press again | Remove the DIM reduction, up to 0 dB. |

Dial rotation operates between **−80 dB and 0 dB**. The display shows the volume and a level indicator after an adjustment.

**DIM is a temporary reduction, not mute.** At −30 dB, pressing the dial takes you to −50 dB. At −75 dB, it takes you to −80 dB and a second press restores −75 dB, provided you haven’t changed the volume in between.

The plugin does not continuously follow volume changes made in other apps. If you also use another controller, check the current volume in CamillaDSP before turning DIM off.

## Aux Fader

1. Switch to the dial layout and drag **sdcamilladsp → Aux Fader** onto a dial.
2. Select the dial and choose **Aux 1**, **Aux 2**, **Aux 3** or **Aux 4** in the **Aux fader** dropdown. Each dial remembers its own selection. New dials default to Aux 1.
3. Turn the dial to adjust that fader by **1 dB per tick**. Press to mute or unmute just that aux. The display shows the aux number, its level in dB and **Muted** when applicable.

Unlike the main dial, auxiliary faders allow gain above 0 dB. The display also follows changes from other controllers. If the level changes but you hear no difference, check that your active CamillaDSP configuration uses the selected aux in a Volume filter on the intended channels.

## Level Meter

Drag **sdcamilladsp → Level Meter** onto a dial. The touch strip starts on **OUTPUT** channels 1 and 2. Each dial remembers its own view, so you can monitor different pairs side by side.

- **Turn** to browse channel pairs (1–2, 3–4, etc.). The selection wraps around.
- **Press** to switch between **INPUT** (capture) and **OUTPUT** (playback). These controls only change the view.
- **Read the bars** for the average signal level (RMS) from −60 to 0 dBFS. The thin marker and number show the peak. A red number means the peak reached or exceeded full scale (0 dBFS). `−∞` means silence.

The meter refreshes about ten times per second. It shows the signal passing through CamillaDSP, not the volume setting. Channel numbers start at 1 on the display, so channel 1 corresponds to channel 0 in a zero-based CamillaDSP configuration.

## Status information

**Press the key to show the next reading.** After rate adjustment, the next press returns to chunk size. Each key remembers its own selection and refreshes about twice a second while visible. Pressing the key only changes the display, not your audio settings.

For example, add two status keys. Press the first twice to monitor clipping and the second three times to watch processing load.

| Key display | Meaning |
| --- | --- |
| **Chunksize: 256** | CamillaDSP reports an audio processing block size of 256 samples. Your number may differ. |
| **Buffer 512** | Playback buffer level in frames. |
| **Clipped 0** | Number of clipped samples since the configuration was loaded. Switching views does not reset the count. |
| **Load 21.5%** | Current CamillaDSP processing load, not total computer CPU usage. |
| **Rate adj. 1.000000** | Resampling ratio adjustment. A value of 1 means 1:1 resampling. |
| **N/A** | The server did not return a numeric value for this reading. Press again to try another view. |
| **No config** | The plugin received a reply but could not read a chunk size. Check that CamillaDSP has a valid configuration loaded. |
| **Offline** | The plugin could not reach CamillaDSP or the request timed out. Check the connection settings and server. |

Chunk size is the number of samples CamillaDSP processes in one block. It is not a volume meter or a preset name. Two presets with the same chunk size will show the same number, even after a successful switch.

## Troubleshooting

### The plugin doesn’t appear in Stream Deck

Check that you opened the `.streamDeckPlugin` file and accepted the installation prompt. Quit and reopen the Stream Deck app, then search for **sdcamilladsp**. Use the key layout for configuration, mute and status actions, or the dial layout for **Main Volume Encoder**, **Aux Fader** and **Level Meter**.

### The connection test fails or the key says Offline

1. Confirm CamillaDSP is running and its WebSocket server is enabled.
2. If CamillaDSP runs on another device, replace `localhost` with that device’s address. `localhost` always points to the computer running Stream Deck.
3. Verify that the port belongs to CamillaDSP’s WebSocket server, not the web interface. Enter the address and port in separate fields.
4. For a remote server, check that it accepts connections from your network and that the firewall permits the configured port.
5. Click **test & save** again. Look for the CamillaDSP version in the settings panel.

### The connection test succeeds, but a preset doesn’t load

- Select the YAML file again and make sure Stream Deck can read it. If it’s on a network drive, confirm the drive is mounted.
- Check that the configuration works in CamillaDSP and that any referenced files exist on the device running it.
- Check CamillaDSP’s logs for configuration errors. The connection test checks the server version, not the validity of a preset.

### The volume controls don’t respond or show an unexpected value

- Select the action and check the saved connection. If CamillaDSP was offline when Stream Deck started, use **edit settings → test & save** to reconnect and read the current volume.
- For keys, check **UP** or **DOWN** and choose a step such as **1 dB**. For a dial, check whether the requested adjustment would go outside the −80 to 0 dB range.
- If you changed the volume in another app, reconnect to refresh the value. The plugin controls CamillaDSP’s main volume, not your computer’s system volume.

## Update the plugin

Download the `.streamDeckPlugin` file from the [latest release](https://github.com/alex-vyverman/camilladsp_streamdeck/releases/latest), double-click it and follow the Stream Deck prompts. After updating, check your **Status information** key or run the connection test to confirm that your server is reachable.

## Get help

If you’re still stuck, [open an issue](https://github.com/alex-vyverman/camilladsp_streamdeck/issues/new). Include your operating system, Stream Deck model and app version, plugin version, CamillaDSP version, and whether CamillaDSP runs locally or on another device. Describe which action you used, what you expected and what appeared on the key or dial.
