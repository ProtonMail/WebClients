import { escapeXML } from "../xml";

export const buildProtocolToast = (launch: string, title: string, body: string): { toastXml: string } => ({
    toastXml: `<toast launch="${escapeXML(launch)}" activationType="protocol">
                <visual>
                <binding template="ToastText02">
                <text id="1">${escapeXML(title)}</text>
                <text id="2">${escapeXML(body)}</text>
                </binding>
                </visual>
                </toast>`,
});
