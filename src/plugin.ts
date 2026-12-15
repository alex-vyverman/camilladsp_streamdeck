import streamDeck from "@elgato/streamdeck";
import { ChangeConfig } from "./actions/change-config";
import { Volume } from "./actions/volume";
import { Status } from "./actions/status";
import { Mute } from "./actions/mute";
import { AuxFader } from "./actions/aux-fader";
import { LevelMeter } from "./actions/level-meter";

streamDeck.actions.registerAction(new ChangeConfig());
streamDeck.actions.registerAction(new Volume());
streamDeck.actions.registerAction(new AuxFader());
streamDeck.actions.registerAction(new LevelMeter());
streamDeck.actions.registerAction(new Status());
streamDeck.actions.registerAction(new Mute());
streamDeck.connect();
