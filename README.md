# Green City hall rent

Rent, customer and payment records for Green City Function Hall (Lalitha Event Decors and Vizag Profiles).

People sign in with Gmail. Only addresses on the app's list can open it. Every change shows on all signed-in phones and computers straight away.

| File | What it does |
|---|---|
| `index.html` | The whole app |
| `firebase.js` | Google sign-in and live data |
| `firebase-config.js` | Your Firebase project's details (filled in) |
| `firestore.rules` | Who may read or change the data |

## Setup, once

This was done on 24-12-2026 with the Firebase project `vpl-rent`, owned by the Lalitha Event Decors Google account. The website is https://lalithaeventdecors.github.io/vpl/. The steps are kept here in case it has to be set up again.

### 1. Create the database
1. Open https://console.firebase.google.com and sign in with the owner's Gmail.
2. Create a project, for example `vpl-rent`. Google Analytics is not needed.
3. Open **Authentication**, press **Get started**, and enable **Google** under Sign-in method.
4. Open **Firestore Database** and create a database in **production mode**. Choose the location `asia-south1` (Mumbai). The location can't be changed later.
5. In Firestore, open the **Rules** tab, replace everything with the text of `firestore.rules`, and press **Publish**.

### 2. Add yourself as the first person
In Firestore, open the **Data** tab and start a collection:

- Collection ID: `members`
- Document ID: your Gmail address in small letters
- Field: `role`, type string, value `admin`

You add everyone else later inside the app.

### 3. Connect the app
1. In **Project settings**, under **Your apps**, add a **Web app**.
2. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `firebase-config.js` in this repository. These values are not secret.

### 4. Put the website online
1. In this repository open **Settings > Pages**. Choose **Deploy from a branch**, then `main` and `/ (root)`. On a free GitHub plan the repository must be public for this. The code is then visible to everyone, but the records are not: they stay in Firebase.
2. In Firebase, open **Authentication > Settings > Authorized domains** and add `lalithaeventdecors.github.io`.
3. Open https://lalithaeventdecors.github.io/vpl/ and sign in.

## Every day

- **Add or remove people:** Settings > People who can sign in. Choose *Add and edit*, *View only*, or *Edit and manage people*.
- **Backup:** Settings > Download backup. Keep the file private, because it holds customer names and phone numbers. Don't put it in this repository.
- **Move records from the Claude version:** download a backup there, then Settings > Restore a backup here.
- **No internet:** the app still opens on a device that has signed in before. Changes are sent when it is back online.

## Check the access rules

The rules are published. A visitor who is not signed in is refused. Also sign in once with a Gmail address that is **not** on the list: it must show "No access yet". Whenever `firestore.rules` changes here, paste it into the Firebase **Rules** tab again and press **Publish**.
