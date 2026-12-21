#include <errno.h>
#include <stdint.h>
#include <string.h>

#include <libavcodec/avcodec.h>
#include <libavutil/log.h>
#include <libavutil/mem.h>
#include <libavutil/opt.h>

#define MAX_PACKET_SIZE 65536

typedef struct {
    AVCodecContext *codec;
    AVFrame *frame;
    // FFmpeg's bit reader can read beyond the encoded data into zero padding.
    uint8_t input[MAX_PACKET_SIZE + AV_INPUT_BUFFER_PADDING_SIZE];
} Decoder;

void decoder_destroy(Decoder *decoder)
{
    if (decoder) {
        av_frame_free(&decoder->frame);
        avcodec_free_context(&decoder->codec);
        av_free(decoder);
    }
}

Decoder *decoder_create(int dts)
{
    const AVCodec *codec = avcodec_find_decoder(dts ? AV_CODEC_ID_DTS : AV_CODEC_ID_EAC3);
    if (!codec)
        return NULL;

    Decoder *decoder = av_mallocz(sizeof(*decoder));
    if (!decoder)
        return NULL;

    av_log_set_level(AV_LOG_QUIET);
    decoder->codec = avcodec_alloc_context3(codec);
    decoder->frame = av_frame_alloc();
    if (!decoder->codec || !decoder->frame ||
        (dts ? av_opt_set_int(decoder->codec->priv_data, "core_only", 1, 0)
             : av_opt_set_double(decoder->codec->priv_data, "drc_scale", 0, 0)) < 0 ||
        avcodec_open2(decoder->codec, codec, NULL) < 0) {
        decoder_destroy(decoder);
        return NULL;
    }
    return decoder;
}

uint8_t *decoder_input(Decoder *decoder)
{
    return decoder->input;
}

int decoder_submit(Decoder *decoder, int length)
{
    if (length <= 0 || length > MAX_PACKET_SIZE)
        return AVERROR(EINVAL);
    memset(decoder->input + length, 0, AV_INPUT_BUFFER_PADDING_SIZE);
    // Keep dependent E-AC-3 frames together when the container groups them into one packet.
    AVPacket packet = { .data = decoder->input, .size = length };
    return avcodec_send_packet(decoder->codec, &packet);
}

int decoder_receive(Decoder *decoder)
{
    int status = avcodec_receive_frame(decoder->codec, decoder->frame);
    if (status == AVERROR(EAGAIN))
        return 0;
    if (status < 0)
        return status;
    if (decoder->frame->format != AV_SAMPLE_FMT_FLTP)
        return AVERROR_INVALIDDATA;
    return decoder->frame->nb_samples;
}

int decoder_channels(Decoder *decoder)
{
    return decoder->frame->ch_layout.nb_channels;
}

uint32_t decoder_channel_mask(Decoder *decoder)
{
    const AVChannelLayout *layout = &decoder->frame->ch_layout;
    if (layout->order != AV_CHANNEL_ORDER_NATIVE || layout->u.mask > UINT32_MAX)
        return 0;
    return (uint32_t) layout->u.mask;
}

int decoder_sample_rate(Decoder *decoder)
{
    return decoder->frame->sample_rate;
}

const uint8_t *decoder_plane(Decoder *decoder, int channel)
{
    if (channel < 0 || channel >= decoder->frame->ch_layout.nb_channels)
        return NULL;
    return decoder->frame->extended_data[channel];
}
