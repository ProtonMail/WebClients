import { Input, type InputProps } from '@proton/atoms/Input/Input';

const TelInput = (props: InputProps) => {
    return <Input type="tel" {...props} />;
};

export default TelInput;
