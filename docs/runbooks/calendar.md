# Runbook RB-CALENDAR: holidays and campuses (B100)

**Never run on a host:** no console sign-in has been run on one yet.

## Purpose

The repeating trips skip the right days, and the list of campuses matches the university.

## Trigger

Yearly, before the academic year; a closure announced during the year.

## Steps

In the console, signed in as an administrator with MFA.

1. **A date:** **Calendar**, **Add a date**: the date, **Applies to**, **Kind** (Public holiday, USJ holiday, Campus closure, Other), the name, and **The date is confirmed** when it is. **Review** shows how many trips and booked passengers the date touches. Saving a new date cancels that day's trips that have no booking and asks each driver with passengers to keep or cancel; on a public or USJ holiday or Other, repeating trips whose driver drives on holidays are left. In the confirmation, **Also cancel the booked trips** cancels every trip of the date and tells every driver and passenger; the console then asks you to type `CANCEL DAY`. **For a new Campus closure this box is already ticked: untick it unless every booked trip must go.** Editing a date's name, kind or note touches no trip while the box is unticked; its day and campus cannot be changed.
2. **A campus:** **Campuses**, then **Add campus** (it starts closed) or the campus's code to change, open or close it, with a reason. A move of more than 500 m asks for the word MOVE. The server refuses to close the last open campus, or one with future trips, repeating trips or open requests.
3. **Gates:** the campus's **Gates and pickup points** tab.

## Verification

The Calendar page lists the dates of the year; the Overview's **Campuses this week** shows the open campuses; the **Audit log** has each change.

## Rollback

Delete a date on the Calendar page: repeating trips can be made on it again, but **trips already cancelled are not restored**. Reopen or change back a campus with a reason.
