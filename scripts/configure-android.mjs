import fs from 'fs';
import path from 'path';

const androidDir = path.resolve('android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(androidDir, 'app', 'build.gradle');
const variablesGradlePath = path.join(androidDir, 'variables.gradle');
const gradlePropsPath = path.join(androidDir, 'gradle.properties');

const requiredPermissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.BLUETOOTH',
  'android.permission.BLUETOOTH_ADMIN',
  'android.permission.BLUETOOTH_SCAN',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.VIBRATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.READ_CONTACTS',
  'android.permission.REQUEST_INSTALL_PACKAGES',
];

if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  for (const perm of requiredPermissions) {
    if (!manifest.includes(perm)) {
      manifest = manifest.replace(
        '<application',
        `    <uses-permission android:name="${perm}" />\n    <application`,
      );
    }
  }

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application android:usesCleartextTraffic="true" android:largeHeap="true"',
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml with hardware connector and sideload permissions.');
}

if (fs.existsSync(variablesGradlePath)) {
  let vars = fs.readFileSync(variablesGradlePath, 'utf8');
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24');
  vars = vars.replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 35');
  vars = vars.replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 35');
  fs.writeFileSync(variablesGradlePath, vars, 'utf8');
  console.log('Updated variables.gradle SDK targets (min 24, compile/target 35).');
}

if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf8');
  if (!props.includes('org.gradle.jvmargs')) {
    props += '\norg.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\n';
  }
  if (!props.includes('android.useAndroidX=true')) {
    props += '\nandroid.useAndroidX=true\n';
  }
  if (!props.includes('android.enableJetifier=true')) {
    props += '\nandroid.enableJetifier=true\n';
  }
  fs.writeFileSync(gradlePropsPath, props, 'utf8');
}

if (fs.existsSync(buildGradlePath)) {
  let appGradle = fs.readFileSync(buildGradlePath, 'utf8');

  // Ensure lint never blocks Play-unlocked release APKs
  if (!appGradle.includes('abortOnError false')) {
    appGradle = appGradle.replace(
      'android {',
      'android {\n    lint {\n        checkReleaseBuilds false\n        abortOnError false\n    }',
    );
  }

  // Ensure single universal APK (no split APKs) for seamless sideloading
  if (!appGradle.includes('splits {')) {
    appGradle = appGradle.replace(
      'buildTypes {',
      'splits {\n        abi {\n            enable false\n        }\n    }\n\n    buildTypes {',
    );
  }

  // Configure release signing using keystore injected by CI
  if (!appGradle.includes('signingConfigs')) {
    const signingBlock = `
    signingConfigs {
        release {
            if (project.hasProperty('RELEASE_STORE_FILE')) {
                storeFile file("\${rootProject.projectDir}/app/" + RELEASE_STORE_FILE)
                storePassword RELEASE_STORE_PASSWORD
                keyAlias RELEASE_KEY_ALIAS
                keyPassword RELEASE_KEY_PASSWORD
            }
        }
    }
`;
    appGradle = appGradle.replace('buildTypes {', `${signingBlock}\n    buildTypes {`);
    appGradle = appGradle.replace(
      /release\s*\{/,
      'release {\n            signingConfig signingConfigs.release',
    );
  }

  fs.writeFileSync(buildGradlePath, appGradle, 'utf8');
  console.log('Configured app/build.gradle universal ABI, signing, and lint resilience.');
}
