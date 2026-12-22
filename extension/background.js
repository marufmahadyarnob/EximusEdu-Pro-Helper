chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "start_process") {
        const mainTab = request.tab;
        const taskType = request.task;

        chrome.tabs.sendMessage(mainTab.id, { action: "scrape_and_get_subjects" }, (response) => {
            if (!response || !response.subjects) return;

            const { subjects, formData } = response;

            // ১ম ট্যাবে কাজ শুরু
            chrome.tabs.sendMessage(mainTab.id, { 
                action: "fill_tab_with_data", 
                formData, 
                subjectValue: subjects[0].value,
                task: taskType
            });

            // বাকি ট্যাবগুলোর কাজ
            for (let i = 1; i < subjects.length; i++) {
                chrome.tabs.create({ url: mainTab.url, active: false }, (newTab) => {
                    chrome.tabs.onUpdated.addListener(function listen(tabId, info) {
                        if (tabId === newTab.id && info.status === 'complete') {
                            chrome.tabs.onUpdated.removeListener(listen);
                            setTimeout(() => {
                                chrome.tabs.sendMessage(newTab.id, { 
                                    action: "fill_tab_with_data", 
                                    formData, 
                                    subjectValue: subjects[i].value,
                                    task: taskType
                                });
                            }, 1500);
                        }
                    });
                });
            }
        });
    }
});