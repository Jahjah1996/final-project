const { createNotification } = require('./notify');

async function test() {
  console.log('Sending test notification...');
  // Note: Assuming a user with ID 1 exists. We can also just mock the DB call if we wanted, 
  // but since we are running in the backend directory, it will connect to DB.
  await createNotification({
    userId: 1, // Let's hope customer or tasker 1 exists. If so, it will look up their email.
    type: 'TEST_EMAIL',
    title: 'Testing Ethereal SMTP integration',
    body: 'If you are seeing this, the notification system successfully bridged to the Ethereal SMTP.',
    link: '/dashboard'
  });

  setTimeout(() => {
    console.log('Done testing.');
    process.exit(0);
  }, 4000);
}

test();
